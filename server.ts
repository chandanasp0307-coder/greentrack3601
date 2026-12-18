import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import dotenv from 'dotenv';
import QRCode from 'qrcode';
import { createServer as createViteServer } from 'vite';
import { db, type DbRunner } from './server/db.ts';
import {
  type CarbonReportPayload,
  estimateCarbonKg,
  generateCarbonExcelBuffer,
  generateCarbonPdfBuffer,
  generateExcelBuffer,
  generatePdfBuffer,
  type ReportPayload,
  SPECIES_RATES,
} from './server/reports.ts';

dotenv.config();

function resolveJwtSecret(): string {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const dataDir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const secretPath = path.join(dataDir, '.jwt_secret');
  if (fs.existsSync(secretPath)) {
    const existing = fs.readFileSync(secretPath, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(secretPath, generated, { mode: 0o600 });
  return generated;
}

const JWT_SECRET = resolveJwtSecret();
const PORT = Number(process.env.PORT || 3000);

type Role = 'admin' | 'volunteer';

interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: Role;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

const uploadsDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
const qrUploadsDir = path.join(uploadsDir, 'qr');
if (!fs.existsSync(qrUploadsDir)) {
  fs.mkdirSync(qrUploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const allowed = ['.jpg', '.jpeg', '.png', '.webp'];
    const safeExt = allowed.includes(ext) ? ext : '.jpg';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!/^image\/(jpeg|jpg|png|webp)$/.test(file.mimetype)) {
      cb(new Error('Only JPEG, PNG, and WebP images are allowed.'));
      return;
    }
    cb(null, true);
  },
});

function signToken(user: AuthUser): string {
  return jwt.sign({ id: user.id, name: user.name, email: user.email, role: user.role }, JWT_SECRET, {
    expiresIn: '7d',
  });
}

function optionalAuth(req: express.Request, _res: express.Response, next: express.NextFunction) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    const token = header.slice(7);
    try {
      req.user = jwt.verify(token, JWT_SECRET) as AuthUser;
    } catch {
      // ignore invalid optional token
    }
  }
  next();
}

function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  try {
    req.user = jwt.verify(header.slice(7), JWT_SECRET) as AuthUser;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

function requireRole(...roles: Role[]) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: `Access denied. Required role: ${roles.join(' or ')}.` });
      return;
    }
    next();
  };
}

function safeUploadedUrl(file?: Express.Multer.File): string | null {
  if (!file) return null;
  const resolved = path.resolve(uploadsDir, file.filename);
  if (!resolved.startsWith(uploadsDir + path.sep)) {
    throw new Error('Invalid upload destination path.');
  }
  return `/uploads/${file.filename}`;
}

function buildPublicPassportPath(treeUid: string): string {
  return `/?tree=${encodeURIComponent(treeUid)}`;
}

function resolveRequestOrigin(req?: express.Request): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  if (req) {
    const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'http';
    const host = req.get('host');
    if (host) return `${proto}://${host}`;
  }
  return `http://localhost:${PORT}`;
}

async function generateTreeQrPng(treeUid: string, targetUrl: string): Promise<{ qrUrl: string; diskPath: string }> {
  const safeName = `${treeUid.replace(/[^a-zA-Z0-9_-]/g, '')}.png`;
  const diskPath = path.resolve(qrUploadsDir, safeName);
  if (!diskPath.startsWith(qrUploadsDir + path.sep)) {
    throw new Error('Invalid QR destination path.');
  }
  await QRCode.toFile(diskPath, targetUrl, {
    width: 320,
    margin: 2,
    color: { dark: '#14532d', light: '#ffffff' },
  });
  return { qrUrl: `/uploads/qr/${safeName}`, diskPath };
}

function removeFileQuietly(filePath?: string | null) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignore cleanup failure
  }
}

async function buildReportPayload(filters: {
  dateFrom?: string;
  dateTo?: string;
  driveId?: number;
  locationId?: number;
  title?: string;
}): Promise<ReportPayload> {
  const conditions: string[] = [];
  const params: any[] = [];

  if (filters.dateFrom) {
    conditions.push('pr.planted_date >= ?');
    params.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    conditions.push('pr.planted_date <= ?');
    params.push(filters.dateTo);
  }
  if (filters.driveId) {
    conditions.push('pr.drive_id = ?');
    params.push(filters.driveId);
  }
  if (filters.locationId) {
    conditions.push('pr.location_id = ?');
    params.push(filters.locationId);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const recRes = await db.query(
    `SELECT pr.*, l.name AS location_name, l.address, l.latitude, l.longitude,
            d.title AS drive_title
     FROM plantation_records pr
     JOIN locations l ON pr.location_id = l.id
     LEFT JOIN Plantation_Drives d ON pr.drive_id = d.id
     ${whereClause}
     ORDER BY pr.planted_date DESC`,
    params
  );

  const records = recRes.rows.map((r) => ({
    ...r,
    trees_planted: Number(r.trees_planted),
    healthy_count: Number(r.healthy_count),
    unhealthy_count: Number(r.unhealthy_count),
    dead_count: Number(r.dead_count),
    latitude: Number(r.latitude),
    longitude: Number(r.longitude),
    co2_kg: estimateCarbonKg(r),
  }));

  const drvConditions: string[] = [];
  const drvParams: any[] = [];
  if (filters.dateFrom) {
    drvConditions.push('d.drive_date >= ?');
    drvParams.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    drvConditions.push('d.drive_date <= ?');
    drvParams.push(filters.dateTo);
  }
  if (filters.driveId) {
    drvConditions.push('d.id = ?');
    drvParams.push(filters.driveId);
  }
  if (filters.locationId) {
    drvConditions.push('d.location_id = ?');
    drvParams.push(filters.locationId);
  }
  const drvWhere = drvConditions.length > 0 ? `WHERE ${drvConditions.join(' AND ')}` : '';
  const drvRes = await db.query(
    `SELECT d.*,
            (SELECT COUNT(*) FROM Trees t WHERE t.drive_id = d.id) AS trees_monitored
     FROM Plantation_Drives d
     ${drvWhere}
     ORDER BY d.drive_date DESC`,
    drvParams
  );

  const regRes = await db.query(
    `SELECT vr.drive_id, u.name
     FROM Volunteer_Registrations vr
     JOIN users u ON vr.user_id = u.id
     WHERE vr.status = 'registered'`
  );
  const volMap = new Map<number, string[]>();
  for (const row of regRes.rows) {
    const arr = volMap.get(Number(row.drive_id)) || [];
    arr.push(row.name);
    volMap.set(Number(row.drive_id), arr);
  }

  const drives = drvRes.rows.map((d) => {
    const vols = volMap.get(Number(d.id)) || [];
    return {
      ...d,
      target_trees: Number(d.target_trees),
      trees_monitored: Number(d.trees_monitored || 0),
      volunteer_count: vols.length,
      volunteers: vols.join(', '),
    };
  });

  const totals = records.reduce(
    (acc, r) => {
      acc.totalTreesPlanted += r.trees_planted;
      acc.totalHealthy += r.healthy_count;
      acc.totalUnhealthy += r.unhealthy_count;
      acc.totalDead += r.dead_count;
      acc.estimatedCo2Kg += r.co2_kg;
      return acc;
    },
    { totalTreesPlanted: 0, totalHealthy: 0, totalUnhealthy: 0, totalDead: 0, estimatedCo2Kg: 0 }
  );
  const surviving = totals.totalHealthy + totals.totalUnhealthy;
  const survivalRate = totals.totalTreesPlanted > 0 ? (surviving / totals.totalTreesPlanted) * 100 : 0;

  let driveTitle: string | undefined;
  if (filters.driveId) {
    driveTitle = drives.find((d) => Number(d.id) === filters.driveId)?.title;
  }
  let locationName: string | undefined;
  if (filters.locationId) {
    const locQ = await db.query('SELECT name FROM locations WHERE id = ?', [filters.locationId]);
    locationName = locQ.rows[0]?.name;
  }

  return {
    title: filters.title || 'GreenTrack 360 Plantation Activity Report',
    generatedAt: new Date().toISOString(),
    filters: {
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
      driveTitle,
      locationName,
    },
    summary: {
      totalRecords: records.length,
      ...totals,
      survivalRate,
    },
    records,
    drives,
  };
}

const CARBON_DISCLAIMER =
  'Estimated annual CO2 offset based on configurable species/age assumptions for verified living (Healthy) trees only. This is an ecological estimate, not a certified carbon credit or verified carbon offset.';

type AgeCategory = 'Sapling' | 'Young' | 'Mature';

function deriveAgeCategory(plantingDate?: string | null, explicit?: string | null): AgeCategory {
  if (explicit === 'Sapling' || explicit === 'Young' || explicit === 'Mature') {
    return explicit;
  }
  if (!plantingDate) return 'Sapling';
  const planted = new Date(plantingDate);
  if (Number.isNaN(planted.getTime())) return 'Sapling';
  const years = (Date.now() - planted.getTime()) / (365.25 * 24 * 3600 * 1000);
  if (years >= 5) return 'Mature';
  if (years >= 2) return 'Young';
  return 'Sapling';
}

async function resolveAbsorptionRate(
  species: string,
  ageCategory: AgeCategory,
  runner: DbRunner = db
): Promise<{ annual_co2_kg: number; source: string; effective_date: string }> {
  const res = await runner.query(
    'SELECT species, age_category, annual_co2_kg, source, effective_date FROM Carbon_Absorption_Rates'
  );
  const rows = res.rows;
  const cleanSpecies = String(species || '').trim().toLowerCase();
  const exact = rows.find(
    (r) => String(r.species || '').trim().toLowerCase() === cleanSpecies && r.age_category === ageCategory
  );
  if (exact) {
    return {
      annual_co2_kg: Number(exact.annual_co2_kg),
      source: String(exact.source),
      effective_date: String(exact.effective_date),
    };
  }
  const sameSpeciesSapling = rows.find(
    (r) => String(r.species || '').trim().toLowerCase() === cleanSpecies && r.age_category === 'Sapling'
  );
  if (sameSpeciesSapling) {
    return {
      annual_co2_kg: Number(sameSpeciesSapling.annual_co2_kg),
      source: String(sameSpeciesSapling.source),
      effective_date: String(sameSpeciesSapling.effective_date),
    };
  }
  const defaultAge = rows.find(
    (r) => String(r.species || '').trim().toLowerCase() === 'default' && r.age_category === ageCategory
  );
  if (defaultAge) {
    return {
      annual_co2_kg: Number(defaultAge.annual_co2_kg),
      source: String(defaultAge.source),
      effective_date: String(defaultAge.effective_date),
    };
  }
  const fallback = rows.find((r) => String(r.species || '').trim().toLowerCase() === 'default');
  if (fallback) {
    return {
      annual_co2_kg: Number(fallback.annual_co2_kg),
      source: String(fallback.source),
      effective_date: String(fallback.effective_date),
    };
  }
  return {
    annual_co2_kg: 10,
    source: 'IPCC Tier-1 Default Tropical/Subtropical Sapling Estimate',
    effective_date: '2026-01-01',
  };
}

async function recordCarbonHistorySnapshot(
  triggerEvent: string,
  opts: { treeId?: number | null; driveId?: number | null; userId?: number | null; notes?: string } = {},
  runner: DbRunner = db
): Promise<void> {
  const agg = await runner.query(
    `SELECT
       COUNT(*) AS total_trees_planted,
       COALESCE(SUM(CASE WHEN latest_verified_condition = 'Healthy' THEN 1 ELSE 0 END), 0) AS alive_trees_count,
       COALESCE(SUM(CASE WHEN latest_verified_condition = 'Needs Attention' THEN 1 ELSE 0 END), 0) AS needs_attention_count,
       COALESCE(SUM(CASE WHEN latest_verified_condition = 'Not Surviving' THEN 1 ELSE 0 END), 0) AS not_surviving_count,
       COALESCE(SUM(CASE WHEN latest_verified_condition NOT IN ('Healthy', 'Needs Attention', 'Not Surviving') THEN 1 ELSE 0 END), 0) AS unverified_trees_count,
       COALESCE(SUM(estimated_annual_co2_kg), 0) AS estimated_annual_co2_kg
     FROM Tree_Carbon_Offset`
  );
  const row = agg.rows[0] || {};
  const co2Kg = Number(Number(row.estimated_annual_co2_kg || 0).toFixed(2));
  const co2Tonnes = Number((co2Kg / 1000).toFixed(4));
  await runner.execute(
    `INSERT INTO Carbon_Offset_History
     (trigger_event, tree_id, drive_id, total_trees_planted, alive_trees_count, needs_attention_count, not_surviving_count, unverified_trees_count, estimated_annual_co2_kg, estimated_annual_co2_tonnes, recorded_by, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      triggerEvent,
      opts.treeId ?? null,
      opts.driveId ?? null,
      Number(row.total_trees_planted || 0),
      Number(row.alive_trees_count || 0),
      Number(row.needs_attention_count || 0),
      Number(row.not_surviving_count || 0),
      Number(row.unverified_trees_count || 0),
      co2Kg,
      co2Tonnes,
      opts.userId ?? null,
      opts.notes || null,
    ]
  );
}

async function recalculateTreeCarbonOffset(
  treeId: number,
  triggerEvent: string,
  userId?: number | null,
  options: { runner?: DbRunner; skipHistory?: boolean; notes?: string } = {}
): Promise<void> {
  const runner = options.runner || db;
  const treeRes = await runner.query('SELECT * FROM Trees WHERE id = ?', [treeId]);
  const tree = treeRes.rows[0];
  if (!tree) return;

  // Strictly use ONLY the latest verified monitoring record for this unique tree_id
  const monRes = await runner.query(
    `SELECT id, tree_condition, monitoring_date
     FROM Tree_Monitoring_Records
     WHERE tree_id = ?
     ORDER BY monitoring_date DESC, id DESC
     LIMIT 1`,
    [treeId]
  );
  const latestMon = monRes.rows[0];
  const latestCondition = latestMon ? String(latestMon.tree_condition) : 'Unverified';
  const ageCategory = deriveAgeCategory(tree.planting_date, tree.age_category);
  const rate = await resolveAbsorptionRate(tree.species, ageCategory, runner);
  const estAnnualKg = latestCondition === 'Healthy' ? Number(rate.annual_co2_kg) : 0;
  const method =
    latestCondition === 'Healthy'
      ? `Verified Healthy -> ${rate.annual_co2_kg} kg CO2/yr (${tree.species} / ${ageCategory})`
      : `Excluded (${latestCondition}) -> 0 kg CO2/yr`;

  const existingOffset = await runner.query('SELECT id FROM Tree_Carbon_Offset WHERE tree_id = ?', [treeId]);
  if (existingOffset.rows[0]) {
    await runner.execute(
      `UPDATE Tree_Carbon_Offset
       SET tree_uid = ?, drive_id = ?, species = ?, age_category = ?, latest_verified_condition = ?,
           latest_monitoring_record_id = ?, latest_monitoring_date = ?, annual_co2_kg = ?,
           estimated_annual_co2_kg = ?, rate_source = ?, calculation_method = ?, calculation_date = CURRENT_TIMESTAMP
       WHERE tree_id = ?`,
      [
        tree.tree_uid,
        Number(tree.drive_id),
        tree.species,
        ageCategory,
        latestCondition,
        latestMon ? Number(latestMon.id) : null,
        latestMon ? String(latestMon.monitoring_date) : null,
        Number(rate.annual_co2_kg),
        estAnnualKg,
        rate.source,
        method,
        treeId,
      ]
    );
  } else {
    await runner.execute(
      `INSERT INTO Tree_Carbon_Offset
       (tree_id, tree_uid, drive_id, species, age_category, latest_verified_condition, latest_monitoring_record_id, latest_monitoring_date, annual_co2_kg, estimated_annual_co2_kg, rate_source, calculation_method)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        treeId,
        tree.tree_uid,
        Number(tree.drive_id),
        tree.species,
        ageCategory,
        latestCondition,
        latestMon ? Number(latestMon.id) : null,
        latestMon ? String(latestMon.monitoring_date) : null,
        Number(rate.annual_co2_kg),
        estAnnualKg,
        rate.source,
        method,
      ]
    );
  }

  if (!options.skipHistory) {
    await recordCarbonHistorySnapshot(
      triggerEvent,
      {
        treeId,
        driveId: Number(tree.drive_id),
        userId,
        notes: options.notes || `${tree.tree_uid} (${tree.species}): ${latestCondition} -> ${estAnnualKg} kg/yr`,
      },
      runner
    );
  }
}

async function recalculateAllCarbonOffsets(
  triggerEvent: string,
  userId?: number | null,
  notes?: string,
  runner: DbRunner = db
): Promise<void> {
  const treesRes = await runner.query('SELECT id FROM Trees ORDER BY id ASC');
  for (const row of treesRes.rows) {
    await recalculateTreeCarbonOffset(Number(row.id), triggerEvent, userId, { runner, skipHistory: true });
  }
  await recordCarbonHistorySnapshot(triggerEvent, { userId, notes }, runner);
}

async function buildCarbonSummary(reqUser?: AuthUser | null) {
  // Ensure any Trees added outside normal route are synced in Tree_Carbon_Offset
  const missingRes = await db.query(
    'SELECT id FROM Trees WHERE id NOT IN (SELECT tree_id FROM Tree_Carbon_Offset)'
  );
  if (missingRes.rows.length > 0) {
    for (const m of missingRes.rows) {
      await recalculateTreeCarbonOffset(Number(m.id), 'auto_sync', null, { skipHistory: true });
    }
    await recordCarbonHistorySnapshot('auto_sync', { notes: 'Synchronized unindexed tree carbon records' });
  }

  const rowsRes = await db.query(
    `SELECT tco.*, t.tree_name, t.planting_date, t.volunteer_id, t.location_name,
            d.title AS drive_title, d.drive_code, d.drive_date,
            u.name AS volunteer_name, u.organization AS volunteer_org
     FROM Tree_Carbon_Offset tco
     JOIN Trees t ON tco.tree_id = t.id
     JOIN Plantation_Drives d ON t.drive_id = d.id
     LEFT JOIN users u ON t.volunteer_id = u.id
     ORDER BY tco.tree_id ASC`
  );

  // Deduplicate strictly by unique tree_id (safety guarantee on top of UNIQUE(tree_id))
  const uniqueTreeMap = new Map<number, any>();
  for (const r of rowsRes.rows) {
    const tid = Number(r.tree_id);
    if (!uniqueTreeMap.has(tid)) {
      uniqueTreeMap.set(tid, {
        ...r,
        tree_id: tid,
        drive_id: Number(r.drive_id),
        volunteer_id: r.volunteer_id !== null && r.volunteer_id !== undefined ? Number(r.volunteer_id) : null,
        annual_co2_kg: Number(r.annual_co2_kg || 0),
        estimated_annual_co2_kg: Number(r.estimated_annual_co2_kg || 0),
      });
    }
  }
  const uniqueTrees = Array.from(uniqueTreeMap.values());

  const aggregateTrees = (list: any[]) => {
    let totalTreesPlanted = 0;
    let aliveTrees = 0;
    let needsAttentionTrees = 0;
    let notSurvivingTrees = 0;
    let unverifiedTrees = 0;
    let estimatedAnnualCo2Kg = 0;

    for (const t of list) {
      totalTreesPlanted++;
      if (t.latest_verified_condition === 'Healthy') {
        aliveTrees++;
        estimatedAnnualCo2Kg += Number(t.estimated_annual_co2_kg || 0);
      } else if (t.latest_verified_condition === 'Needs Attention') {
        needsAttentionTrees++;
      } else if (t.latest_verified_condition === 'Not Surviving') {
        notSurvivingTrees++;
      } else {
        unverifiedTrees++;
      }
    }
    estimatedAnnualCo2Kg = Number(estimatedAnnualCo2Kg.toFixed(2));
    return {
      totalTreesPlanted,
      aliveTrees,
      needsAttentionTrees,
      notSurvivingTrees,
      unverifiedTrees,
      estimatedAnnualCo2Kg,
      estimatedAnnualCo2Tonnes: Number((estimatedAnnualCo2Kg / 1000).toFixed(4)),
    };
  };

  const summary = aggregateTrees(uniqueTrees);

  // By Plantation Drive
  const driveMap = new Map<number, any>();
  for (const t of uniqueTrees) {
    const did = t.drive_id;
    if (!driveMap.has(did)) {
      driveMap.set(did, {
        drive_id: did,
        drive_code: t.drive_code,
        drive_title: t.drive_title,
        location_name: t.location_name,
        drive_date: t.drive_date,
        total_planted: 0,
        alive_trees: 0,
        needs_attention_trees: 0,
        not_surviving_trees: 0,
        unverified_trees: 0,
        estimated_annual_co2_kg: 0,
        estimated_annual_co2_tonnes: 0,
      });
    }
    const entry = driveMap.get(did);
    entry.total_planted++;
    if (t.latest_verified_condition === 'Healthy') {
      entry.alive_trees++;
      entry.estimated_annual_co2_kg += t.estimated_annual_co2_kg;
    } else if (t.latest_verified_condition === 'Needs Attention') {
      entry.needs_attention_trees++;
    } else if (t.latest_verified_condition === 'Not Surviving') {
      entry.not_surviving_trees++;
    } else {
      entry.unverified_trees++;
    }
  }
  const byDrive = Array.from(driveMap.values())
    .map((d) => ({
      ...d,
      estimated_annual_co2_kg: Number(d.estimated_annual_co2_kg.toFixed(2)),
      estimated_annual_co2_tonnes: Number((d.estimated_annual_co2_kg / 1000).toFixed(4)),
    }))
    .sort((a, b) => b.estimated_annual_co2_kg - a.estimated_annual_co2_kg);

  // By Species + Age Category
  const speciesMap = new Map<string, any>();
  for (const t of uniqueTrees) {
    const key = `${t.species}::${t.age_category}`;
    if (!speciesMap.has(key)) {
      speciesMap.set(key, {
        species: t.species,
        age_category: t.age_category,
        total_planted: 0,
        alive_trees: 0,
        needs_attention_trees: 0,
        not_surviving_trees: 0,
        annual_co2_kg_rate: t.annual_co2_kg,
        estimated_annual_co2_kg: 0,
        estimated_annual_co2_tonnes: 0,
        source: t.rate_source,
      });
    }
    const sp = speciesMap.get(key);
    sp.total_planted++;
    if (t.latest_verified_condition === 'Healthy') {
      sp.alive_trees++;
      sp.estimated_annual_co2_kg += t.estimated_annual_co2_kg;
    } else if (t.latest_verified_condition === 'Needs Attention') {
      sp.needs_attention_trees++;
    } else if (t.latest_verified_condition === 'Not Surviving') {
      sp.not_surviving_trees++;
    }
  }
  const bySpecies = Array.from(speciesMap.values())
    .map((s) => ({
      ...s,
      estimated_annual_co2_kg: Number(s.estimated_annual_co2_kg.toFixed(2)),
      estimated_annual_co2_tonnes: Number((s.estimated_annual_co2_kg / 1000).toFixed(4)),
    }))
    .sort((a, b) => b.estimated_annual_co2_kg - a.estimated_annual_co2_kg);

  // By Volunteer (strictly deduplicated by unique tree_id)
  const volunteerMap = new Map<number, any>();
  for (const t of uniqueTrees) {
    const vid = t.volunteer_id || 0;
    if (!volunteerMap.has(vid)) {
      volunteerMap.set(vid, {
        volunteer_id: vid,
        volunteer_name: t.volunteer_name || 'Community Steward',
        organization: t.volunteer_org || 'Community Volunteers',
        trees_planted: 0,
        alive_trees: 0,
        needs_attention_trees: 0,
        not_surviving_trees: 0,
        estimated_annual_co2_kg: 0,
        estimated_annual_co2_tonnes: 0,
      });
    }
    const vEntry = volunteerMap.get(vid);
    vEntry.trees_planted++;
    if (t.latest_verified_condition === 'Healthy') {
      vEntry.alive_trees++;
      vEntry.estimated_annual_co2_kg += t.estimated_annual_co2_kg;
    } else if (t.latest_verified_condition === 'Needs Attention') {
      vEntry.needs_attention_trees++;
    } else if (t.latest_verified_condition === 'Not Surviving') {
      vEntry.not_surviving_trees++;
    }
  }
  const byVolunteer = Array.from(volunteerMap.values())
    .map((v) => ({
      ...v,
      estimated_annual_co2_kg: Number(v.estimated_annual_co2_kg.toFixed(2)),
      estimated_annual_co2_tonnes: Number((v.estimated_annual_co2_kg / 1000).toFixed(4)),
    }))
    .sort((a, b) => b.estimated_annual_co2_kg - a.estimated_annual_co2_kg);

  let myContribution: any = null;
  if (reqUser) {
    const myTrees = uniqueTrees.filter((t) => t.volunteer_id === reqUser.id);
    const myStats = aggregateTrees(myTrees);
    myContribution = {
      treesPlanted: myStats.totalTreesPlanted,
      aliveTrees: myStats.aliveTrees,
      needsAttentionTrees: myStats.needsAttentionTrees,
      notSurvivingTrees: myStats.notSurvivingTrees,
      estimatedAnnualCo2Kg: myStats.estimatedAnnualCo2Kg,
      estimatedAnnualCo2Tonnes: myStats.estimatedAnnualCo2Tonnes,
    };
  }

  const ratesRes = await db.query(
    `SELECT r.*, u.name AS updated_by_name
     FROM Carbon_Absorption_Rates r
     LEFT JOIN users u ON r.updated_by = u.id
     ORDER BY CASE WHEN r.species = 'Default' THEN 1 ELSE 0 END, r.species ASC,
              CASE r.age_category WHEN 'Sapling' THEN 1 WHEN 'Young' THEN 2 ELSE 3 END`
  );

  const histRes = await db.query(
    `SELECT h.*, u.name AS recorded_by_name
     FROM Carbon_Offset_History h
     LEFT JOIN users u ON h.recorded_by = u.id
     ORDER BY h.id DESC
     LIMIT 40`
  );

  // Volunteer Organisation Carbon Offset (strictly deduplicated by unique tree_id)
  const monOrgsRes = await db.query(
    `SELECT DISTINCT tmr.tree_id, u.organization
     FROM Tree_Monitoring_Records tmr
     JOIN users u ON tmr.volunteer_id = u.id
     WHERE u.organization IS NOT NULL AND TRIM(u.organization) != ''`
  );
  const treeOrgTouchMap = new Map<string, Set<number>>();
  for (const t of uniqueTrees) {
    const org = String(t.volunteer_org || '').trim() || 'Community Volunteers';
    if (!treeOrgTouchMap.has(org)) treeOrgTouchMap.set(org, new Set<number>());
    treeOrgTouchMap.get(org)!.add(t.tree_id);
  }
  for (const m of monOrgsRes.rows) {
    const org = String(m.organization || '').trim();
    if (!org) continue;
    if (!treeOrgTouchMap.has(org)) treeOrgTouchMap.set(org, new Set<number>());
    treeOrgTouchMap.get(org)!.add(Number(m.tree_id));
  }

  // Attribution table grouped by tree owner's organization (no cross-org duplicate counting)
  const ownerOrgMap = new Map<string, any[]>();
  for (const t of uniqueTrees) {
    const org = String(t.volunteer_org || '').trim() || 'Community Volunteers';
    if (!ownerOrgMap.has(org)) ownerOrgMap.set(org, []);
    ownerOrgMap.get(org)!.push(t);
  }
  const organisations = Array.from(ownerOrgMap.entries())
    .map(([orgName, list]) => {
      const s = aggregateTrees(list);
      return {
        organization: orgName,
        totalTreesPlanted: s.totalTreesPlanted,
        aliveTrees: s.aliveTrees,
        needsAttentionTrees: s.needsAttentionTrees,
        notSurvivingTrees: s.notSurvivingTrees,
        estimatedAnnualCo2Kg: s.estimatedAnnualCo2Kg,
        estimatedAnnualCo2Tonnes: s.estimatedAnnualCo2Tonnes,
      };
    })
    .sort((a, b) => b.estimatedAnnualCo2Kg - a.estimatedAnnualCo2Kg);

  let myOrganisation: any = null;
  if (reqUser) {
    const userRowRes = await db.query('SELECT organization FROM users WHERE id = ?', [reqUser.id]);
    const userOrg = String(userRowRes.rows[0]?.organization || '').trim();
    if (userOrg) {
      const touchedIds = treeOrgTouchMap.get(userOrg) || new Set<number>();
      const orgTrees = uniqueTrees.filter((t) => touchedIds.has(t.tree_id));
      const orgPlanted = orgTrees.filter(
        (t) => String(t.volunteer_org || '').trim().toLowerCase() === userOrg.toLowerCase()
      );
      const orgStats = aggregateTrees(orgTrees);
      const orgDriveMap = new Map<number, any>();
      for (const t of orgTrees) {
        if (!orgDriveMap.has(t.drive_id)) {
          orgDriveMap.set(t.drive_id, {
            drive_id: t.drive_id,
            drive_code: t.drive_code,
            drive_title: t.drive_title,
            location_name: t.location_name,
            total_planted: 0,
            alive_trees: 0,
            needs_attention_trees: 0,
            not_surviving_trees: 0,
            estimated_annual_co2_kg: 0,
          });
        }
        const de = orgDriveMap.get(t.drive_id);
        de.total_planted++;
        if (t.latest_verified_condition === 'Healthy') {
          de.alive_trees++;
          de.estimated_annual_co2_kg += t.estimated_annual_co2_kg;
        } else if (t.latest_verified_condition === 'Needs Attention') {
          de.needs_attention_trees++;
        } else if (t.latest_verified_condition === 'Not Surviving') {
          de.not_surviving_trees++;
        }
      }

      myOrganisation = {
        organization: userOrg,
        totalTreesPlanted: orgPlanted.length,
        totalUniqueTreesMonitored: orgStats.totalTreesPlanted,
        aliveTrees: orgStats.aliveTrees,
        needsAttentionTrees: orgStats.needsAttentionTrees,
        notSurvivingTrees: orgStats.notSurvivingTrees,
        estimatedAnnualCo2Kg: orgStats.estimatedAnnualCo2Kg,
        estimatedAnnualCo2Tonnes: orgStats.estimatedAnnualCo2Tonnes,
        byDrive: Array.from(orgDriveMap.values()).map((d) => ({
          ...d,
          estimated_annual_co2_kg: Number(d.estimated_annual_co2_kg.toFixed(2)),
        })),
        progressReport: orgTrees.map((t) => ({
          tree_id: t.tree_id,
          tree_uid: t.tree_uid,
          tree_name: t.tree_name,
          species: t.species,
          age_category: t.age_category,
          drive_title: t.drive_title,
          latest_verified_condition: t.latest_verified_condition,
          latest_monitoring_date: t.latest_monitoring_date,
          estimated_annual_co2_kg: t.estimated_annual_co2_kg,
        })),
      };
    }
  }

  return {
    disclaimer: CARBON_DISCLAIMER,
    summary,
    byDrive,
    bySpecies,
    byVolunteer,
    myContribution,
    rates: ratesRes.rows.map((r) => ({
      ...r,
      annual_co2_kg: Number(r.annual_co2_kg),
    })),
    history: histRes.rows.map((h) => ({
      ...h,
      estimated_annual_co2_kg: Number(h.estimated_annual_co2_kg),
      estimated_annual_co2_tonnes: Number(h.estimated_annual_co2_tonnes),
    })),
    organisationSummary: {
      organisations,
      myOrganisation,
    },
  };
}

async function buildCarbonReportPayload(title?: string): Promise<CarbonReportPayload> {
  const data = await buildCarbonSummary(null);
  return {
    title: title || 'GreenTrack 360 Annual Carbon Offset Estimate Report',
    generatedAt: new Date().toISOString(),
    disclaimer: data.disclaimer,
    summary: data.summary,
    byDrive: data.byDrive,
    bySpecies: data.bySpecies,
    assumptions: data.rates.map((r: any) => ({
      species: r.species,
      age_category: r.age_category,
      annual_co2_kg: Number(r.annual_co2_kg),
      source: r.source,
      effective_date: r.effective_date,
      notes: r.notes || null,
    })),
    history: data.history.map((h: any) => ({
      trigger_event: h.trigger_event,
      total_trees_planted: Number(h.total_trees_planted),
      alive_trees_count: Number(h.alive_trees_count),
      estimated_annual_co2_kg: Number(h.estimated_annual_co2_kg),
      estimated_annual_co2_tonnes: Number(h.estimated_annual_co2_tonnes),
      calculation_date: String(h.calculation_date),
      notes: h.notes || null,
    })),
  };
}

async function startServer() {
  await db.init();
  // Ensure QR PNG assets exist for seeded trees
  try {
    const seedTrees = await db.query('SELECT tree_uid FROM Trees');
    const appOrigin = process.env.APP_URL ? process.env.APP_URL.replace(/\/+$/, '') : `http://localhost:${PORT}`;
    for (const row of seedTrees.rows) {
      if (row.tree_uid) {
        const safeName = `${String(row.tree_uid).replace(/[^a-zA-Z0-9_-]/g, '')}.png`;
        const expectedPath = path.resolve(qrUploadsDir, safeName);
        if (!fs.existsSync(expectedPath)) {
          await generateTreeQrPng(row.tree_uid, `${appOrigin}${buildPublicPassportPath(row.tree_uid)}`);
        }
      }
    }
  } catch (err) {
    console.warn('Seed QR generation skipped:', (err as Error).message);
  }

  // Synchronize Tree_Carbon_Offset on startup without duplicating history if already up to date
  try {
    const missingOffset = await db.query('SELECT id FROM Trees WHERE id NOT IN (SELECT tree_id FROM Tree_Carbon_Offset)');
    const histCount = await db.query('SELECT COUNT(*) as c FROM Carbon_Offset_History');
    if (missingOffset.rows.length > 0 || Number(histCount.rows[0]?.c || 0) === 0) {
      await recalculateAllCarbonOffsets(
        'initial_sync',
        null,
        'Initial carbon offset synchronization from verified tree monitoring records'
      );
    }
  } catch (err) {
    console.warn('Carbon offset startup sync skipped:', (err as Error).message);
  }

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  app.use('/uploads', express.static(uploadsDir));

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    next();
  });

  app.get('/api/health', async (_req, res) => {
    try {
      const counts = await db.query('SELECT COUNT(*) as c FROM Trees');
      res.json({ status: 'ok', database: db.clientType, trees: counts.rows[0]?.c || 0 });
    } catch (err) {
      res.status(500).json({ status: 'error', message: (err as Error).message });
    }
  });

  app.get('/api/config/public', async (_req, res) => {
    try {
      const adminRow = await db.query("SELECT COUNT(*) as c FROM users WHERE role = 'admin'");
      const adminClaimed = Number(adminRow.rows[0]?.c || 0) > 0;
      const googleClientId = process.env.VITE_GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '';
      res.json({
        adminClaimed,
        bootstrapRequired: Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE),
        googleClientId,
        driveConfigured: Boolean(googleClientId),
        googleMapsApiKey: process.env.VITE_GOOGLE_MAPS_API_KEY || '',
        dbClient: db.clientType,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // First-run Admin Bootstrap
  app.post('/api/auth/claim-admin', async (req, res) => {
    try {
      const { name, email, password, passcode } = req.body || {};
      const existingAdmins = await db.query("SELECT COUNT(*) as c FROM users WHERE role = 'admin'");
      if (Number(existingAdmins.rows[0]?.c || 0) > 0) {
        res.status(409).json({ error: 'Admin account has already been claimed. Please sign in.' });
        return;
      }
      const envPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE;
      if (envPasscode) {
        const a = Buffer.from(String(passcode || ''));
        const b = Buffer.from(envPasscode);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          res.status(403).json({ error: 'Invalid admin setup passcode.' });
          return;
        }
      }
      const cleanName = String(name || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPw = String(password || '');
      if (!cleanName || !/^\S+@\S+\.\S+$/.test(cleanEmail) || cleanPw.length < 6) {
        res.status(400).json({ error: 'Valid name, email, and password (min 6 chars) are required.' });
        return;
      }
      const existingEmail = await db.query('SELECT id FROM users WHERE email = ?', [cleanEmail]);
      if (existingEmail.rows.length > 0) {
        res.status(409).json({ error: 'Email already registered.' });
        return;
      }
      const hash = bcrypt.hashSync(cleanPw, 10);
      const inserted = await db.execute(
        'INSERT INTO users (name, email, password_hash, role, organization, status) VALUES (?, ?, ?, ?, ?, ?)',
        [cleanName, cleanEmail, hash, 'admin', 'GreenTrack 360 HQ', 'active']
      );
      const user: AuthUser = { id: inserted.insertId!, name: cleanName, email: cleanEmail, role: 'admin' };
      res.status(201).json({ token: signToken(user), user });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Create Admin Account
  app.post('/api/auth/create-admin', optionalAuth, async (req, res) => {
    try {
      const { name, email, password, phone, organization, passcode } = req.body || {};
      const cleanName = String(name || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPw = String(password || '');
      if (!cleanName || !/^\S+@\S+\.\S+$/.test(cleanEmail) || cleanPw.length < 6) {
        res.status(400).json({ error: 'Valid name, email, and password (min 6 chars) are required.' });
        return;
      }

      const envPasscode = process.env.ADMIN_BOOTSTRAP_PASSCODE;
      if (envPasscode && req.user?.role !== 'admin') {
        const a = Buffer.from(String(passcode || ''));
        const b = Buffer.from(envPasscode);
        const passcodeOk = a.length === b.length && crypto.timingSafeEqual(a, b);
        if (!passcodeOk) {
          res.status(403).json({ error: 'Invalid admin setup passcode.' });
          return;
        }
      }

      const existingEmail = await db.query('SELECT id FROM users WHERE email = ?', [cleanEmail]);
      if (existingEmail.rows.length > 0) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const hash = bcrypt.hashSync(cleanPw, 10);
      const inserted = await db.execute(
        'INSERT INTO users (name, email, password_hash, role, phone, organization, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [cleanName, cleanEmail, hash, 'admin', phone || null, organization || 'GreenTrack 360 HQ', 'active']
      );
      const user: AuthUser = { id: inserted.insertId!, name: cleanName, email: cleanEmail, role: 'admin' };
      res.status(201).json({ token: signToken(user), user });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Volunteer Registration (Strictly Volunteer role)
  app.post('/api/auth/register', async (req, res) => {
    try {
      const { name, email, password, phone, organization } = req.body || {};
      const cleanName = String(name || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPw = String(password || '');
      if (!cleanName || !/^\S+@\S+\.\S+$/.test(cleanEmail) || cleanPw.length < 6) {
        res.status(400).json({ error: 'Valid name, email, and password (min 6 chars) are required.' });
        return;
      }
      const existing = await db.query('SELECT id FROM users WHERE email = ?', [cleanEmail]);
      if (existing.rows.length > 0) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      const hash = bcrypt.hashSync(cleanPw, 10);
      const inserted = await db.execute(
        'INSERT INTO users (name, email, password_hash, role, phone, organization, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [cleanName, cleanEmail, hash, 'volunteer', phone || null, organization || 'Community Volunteer', 'active']
      );
      const user: AuthUser = { id: inserted.insertId!, name: cleanName, email: cleanEmail, role: 'volunteer' };
      res.status(201).json({ token: signToken(user), user });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, password } = req.body || {};
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPw = String(password || '');
      if (!cleanEmail || !cleanPw) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }
      const found = await db.query('SELECT * FROM users WHERE email = ?', [cleanEmail]);
      const row = found.rows[0];
      if (!row || !bcrypt.compareSync(cleanPw, row.password_hash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      if (row.status === 'suspended') {
        res.status(403).json({ error: 'Account is suspended. Contact an administrator.' });
        return;
      }
      const user: AuthUser = { id: Number(row.id), name: row.name, email: row.email, role: row.role };
      res.json({
        token: signToken(user),
        user: {
          ...user,
          phone: row.phone,
          organization: row.organization,
          status: row.status,
          created_at: row.created_at,
        },
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    res.json({
      ok: true,
      message: `If an account exists for ${cleanEmail}, password recovery instructions have been queued. Contact your GreenTrack 360 administrator for immediate credential assistance.`,
    });
  });

  app.get('/api/auth/me', requireAuth, async (req, res) => {
    const found = await db.query(
      'SELECT id, name, email, role, phone, organization, status, created_at FROM users WHERE id = ?',
      [req.user!.id]
    );
    if (!found.rows[0]) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: found.rows[0] });
  });

  app.put('/api/auth/profile', requireAuth, async (req, res) => {
    try {
      const { name, phone, organization, password } = req.body || {};
      const cleanName = String(name || '').trim();
      if (!cleanName) {
        res.status(400).json({ error: 'Name is required.' });
        return;
      }
      if (password) {
        if (String(password).length < 6) {
          res.status(400).json({ error: 'New password must be at least 6 characters.' });
          return;
        }
        const hash = bcrypt.hashSync(String(password), 10);
        await db.execute(
          'UPDATE users SET name = ?, phone = ?, organization = ?, password_hash = ? WHERE id = ?',
          [cleanName, phone || null, organization || null, hash, req.user!.id]
        );
      } else {
        await db.execute(
          'UPDATE users SET name = ?, phone = ?, organization = ? WHERE id = ?',
          [cleanName, phone || null, organization || null, req.user!.id]
        );
      }
      const updated = await db.query(
        'SELECT id, name, email, role, phone, organization, status, created_at FROM users WHERE id = ?',
        [req.user!.id]
      );
      const u = updated.rows[0];
      res.json({ user: u, token: signToken({ id: u.id, name: u.name, email: u.email, role: u.role }) });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Users management (Admin only)
  app.get('/api/users', requireAuth, requireRole('admin'), async (_req, res) => {
    const result = await db.query(
      'SELECT id, name, email, role, phone, organization, status, created_at FROM users ORDER BY created_at DESC'
    );
    res.json({ users: result.rows });
  });

  app.post('/api/users', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const { name, email, password, role, phone, organization } = req.body || {};
      const cleanName = String(name || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const cleanPw = String(password || '');
      const validRoles: Role[] = ['admin', 'volunteer'];
      if (!cleanName || !/^\S+@\S+\.\S+$/.test(cleanEmail) || cleanPw.length < 6 || !validRoles.includes(role)) {
        res.status(400).json({ error: 'Valid name, email, password (>=6 chars), and role (admin or volunteer) are required.' });
        return;
      }
      const dup = await db.query('SELECT id FROM users WHERE email = ?', [cleanEmail]);
      if (dup.rows.length > 0) {
        res.status(409).json({ error: 'Email already exists.' });
        return;
      }
      const hash = bcrypt.hashSync(cleanPw, 10);
      const ins = await db.execute(
        'INSERT INTO users (name, email, password_hash, role, phone, organization, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [cleanName, cleanEmail, hash, role, phone || null, organization || null, 'active']
      );
      const created = await db.query(
        'SELECT id, name, email, role, phone, organization, status, created_at FROM users WHERE id = ?',
        [ins.insertId]
      );
      res.status(201).json({ user: created.rows[0] });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.patch('/api/users/:id', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const targetId = Number(req.params.id);
      const { role, status } = req.body || {};
      const found = await db.query('SELECT id, role, status FROM users WHERE id = ?', [targetId]);
      if (!found.rows[0]) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      const nextRole = role && ['admin', 'volunteer'].includes(role) ? role : found.rows[0].role;
      const nextStatus = status && ['active', 'suspended'].includes(status) ? status : found.rows[0].status;
      if (targetId === req.user!.id && nextRole !== 'admin') {
        res.status(400).json({ error: 'You cannot downgrade your own admin role.' });
        return;
      }
      await db.execute('UPDATE users SET role = ?, status = ? WHERE id = ?', [nextRole, nextStatus, targetId]);
      const updated = await db.query(
        'SELECT id, name, email, role, phone, organization, status, created_at FROM users WHERE id = ?',
        [targetId]
      );
      res.json({ user: updated.rows[0] });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/users/:id', requireAuth, requireRole('admin'), async (req, res) => {
    const targetId = Number(req.params.id);
    if (targetId === req.user!.id) {
      res.status(400).json({ error: 'Cannot delete your own active account.' });
      return;
    }
    await db.execute('DELETE FROM users WHERE id = ?', [targetId]);
    res.json({ ok: true });
  });

  // Dashboard real-time progress metrics
  app.get('/api/dashboard', async (_req, res) => {
    try {
      const recordsRes = await db.query(
        `SELECT pr.*, l.name AS location_name, l.latitude, l.longitude
         FROM plantation_records pr
         JOIN locations l ON pr.location_id = l.id`
      );
      const drivesRes = await db.query(
        `SELECT d.*,
                (SELECT COUNT(*) FROM Volunteer_Registrations vr WHERE vr.drive_id = d.id AND vr.status = 'registered') AS volunteer_count,
                (SELECT COUNT(*) FROM Trees t WHERE t.drive_id = d.id) AS trees_registered,
                (SELECT COUNT(DISTINCT tmr.tree_id) FROM Tree_Monitoring_Records tmr JOIN Trees t ON tmr.tree_id = t.id WHERE t.drive_id = d.id) AS trees_monitored,
                (SELECT COUNT(*) FROM Trees t WHERE t.drive_id = d.id AND t.current_condition = 'Healthy') AS healthy_trees,
                (SELECT COUNT(*) FROM Trees t WHERE t.drive_id = d.id AND t.current_condition = 'Needs Attention') AS attention_trees,
                (SELECT COUNT(*) FROM Trees t WHERE t.drive_id = d.id AND t.current_condition = 'Not Surviving') AS not_surviving_trees
         FROM Plantation_Drives d
         ORDER BY d.drive_date DESC`
      );
      const treesRes = await db.query('SELECT id, drive_id, volunteer_id, current_condition FROM Trees');
      const monitoredTreesCountRes = await db.query('SELECT COUNT(DISTINCT tree_id) as c FROM Tree_Monitoring_Records');
      const survivalRes = await db.query(
        'SELECT * FROM Drive_Survival_Reports ORDER BY monitoring_date DESC, id DESC'
      );
      const latestSurvivalByDrive = new Map<number, any>();
      for (const sr of survivalRes.rows) {
        const dId = Number(sr.drive_id);
        if (!latestSurvivalByDrive.has(dId)) {
          latestSurvivalByDrive.set(dId, sr);
        }
      }
      const volMonitoringSet = new Set<number>();
      for (const t of treesRes.rows) {
        if (t.volunteer_id) volMonitoringSet.add(Number(t.volunteer_id));
      }
      const tmrVolRes = await db.query('SELECT DISTINCT volunteer_id FROM Tree_Monitoring_Records WHERE volunteer_id IS NOT NULL');
      for (const row of tmrVolRes.rows) {
        if (row.volunteer_id) volMonitoringSet.add(Number(row.volunteer_id));
      }
      for (const sr of survivalRes.rows) {
        if (sr.volunteer_id) volMonitoringSet.add(Number(sr.volunteer_id));
      }
      const regVolunteersRes = await db.query(
        "SELECT COUNT(*) as c FROM Volunteer_Registrations WHERE status = 'registered'"
      );
      const usersVolRes = await db.query("SELECT COUNT(*) as c FROM users WHERE role = 'volunteer'");
      const locsRes = await db.query('SELECT COUNT(*) as c FROM locations');

      let totalTreesPlanted = 0;
      let totalHealthy = 0;
      let totalUnhealthy = 0;
      let totalDead = 0;
      let estimatedCo2Kg = 0;

      const monthlyMap = new Map<string, number>();
      const yearlyCarbonMap = new Map<string, number>();
      const speciesMap = new Map<string, number>();
      const siteSurvival: Array<{ location: string; planted: number; surviving: number; rate: number }> = [];

      for (const r of recordsRes.rows) {
        const planted = Number(r.trees_planted);
        const healthy = Number(r.healthy_count);
        const unhealthy = Number(r.unhealthy_count);
        const dead = Number(r.dead_count);
        const co2 = estimateCarbonKg(r);

        totalTreesPlanted += planted;
        totalHealthy += healthy;
        totalUnhealthy += unhealthy;
        totalDead += dead;
        estimatedCo2Kg += co2;

        const month = String(r.planted_date).slice(0, 7);
        monthlyMap.set(month, (monthlyMap.get(month) || 0) + planted);

        const year = String(r.planted_date).slice(0, 4);
        yearlyCarbonMap.set(year, (yearlyCarbonMap.get(year) || 0) + co2);

        speciesMap.set(r.species, (speciesMap.get(r.species) || 0) + planted);

        const surv = healthy + unhealthy;
        siteSurvival.push({
          location: r.location_name,
          planted,
          surviving: surv,
          rate: planted > 0 ? Number(((surv / planted) * 100).toFixed(1)) : 0,
        });
      }

      let treesHealthy = 0;
      let treesNeedsAttention = 0;
      let treesNotSurviving = 0;
      for (const t of treesRes.rows) {
        if (t.current_condition === 'Healthy') treesHealthy++;
        else if (t.current_condition === 'Needs Attention') treesNeedsAttention++;
        else if (t.current_condition === 'Not Surviving') treesNotSurviving++;
      }

      // Include individual registered trees in total planted count alongside historical aggregate records
      const registeredTreesTotal = treesRes.rows.length;
      const totalPortfolioPlanted = totalTreesPlanted + registeredTreesTotal;
      const totalSurviving = totalHealthy + totalUnhealthy + treesHealthy + treesNeedsAttention;
      const survivalRate = totalPortfolioPlanted > 0 ? (totalSurviving / totalPortfolioPlanted) * 100 : 0;

      const activeDrives = drivesRes.rows.filter((d) => d.status === 'published').length;
      const completedDrives = drivesRes.rows.filter((d) => d.status === 'completed').length;

      res.json({
        stats: {
          totalTreesPlanted: totalPortfolioPlanted,
          totalSurviving,
          survivalRate: Number(survivalRate.toFixed(1)),
          estimatedCo2Kg: Math.round(estimatedCo2Kg),
          totalVolunteers: Number(usersVolRes.rows[0]?.c || 0),
          totalRegisteredVolunteers: Number(regVolunteersRes.rows[0]?.c || 0),
          totalVolunteersMonitoring: volMonitoringSet.size,
          totalLocations: Number(locsRes.rows[0]?.c || 0),
          totalDrives: drivesRes.rows.length,
          activeDrives,
          completedDrives,
          totalTreesRegistered: registeredTreesTotal,
          totalTreesMonitored: Number(monitoredTreesCountRes.rows[0]?.c || 0),
          treesHealthy,
          treesNeedsAttention,
          treesNotSurviving,
        },
        healthBreakdown: { healthy: totalHealthy, unhealthy: totalUnhealthy, dead: totalDead },
        driveProgress: drivesRes.rows.map((d) => {
          const sr = latestSurvivalByDrive.get(Number(d.id));
          return {
            id: Number(d.id),
            drive_code: d.drive_code,
            title: d.title,
            status: d.status,
            drive_date: d.drive_date,
            location_name: d.location_name,
            target_trees: Number(d.target_trees),
            trees_registered: Number(d.trees_registered || 0),
            trees_monitored: Number(d.trees_monitored || 0),
            healthy_trees: sr ? Number(sr.total_trees_alive) : Number(d.healthy_trees || 0),
            attention_trees: sr ? Number(sr.total_trees_needing_attention) : Number(d.attention_trees || 0),
            not_surviving_trees: sr ? Number(sr.total_trees_dead) : Number(d.not_surviving_trees || 0),
            reported_planted: sr ? Number(sr.total_trees_planted) : Number(d.trees_registered || 0),
            volunteer_count: Number(d.volunteer_count || 0),
            volunteer_capacity: Number(d.volunteer_capacity || 0),
          };
        }),
        monthlyPlantations: Array.from(monthlyMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([month, trees]) => ({ month, trees })),
        yearlyCarbon: Array.from(yearlyCarbonMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([year, co2Kg]) => ({ year, co2Kg })),
        speciesBreakdown: Array.from(speciesMap.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([species, trees]) => ({ species, trees })),
        survivalBySite: siteSurvival,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Locations
  app.get('/api/locations', async (_req, res) => {
    const result = await db.query(
      `SELECT l.*,
              (SELECT COUNT(*) FROM Plantation_Drives d WHERE d.location_id = l.id) AS drive_count,
              (SELECT COALESCE(SUM(pr.trees_planted), 0) FROM plantation_records pr WHERE pr.location_id = l.id) AS total_trees
       FROM locations l
       ORDER BY l.id ASC`
    );
    res.json({ locations: result.rows });
  });

  app.post('/api/locations', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const { name, address, city, state, latitude, longitude, area_hectares, soil_type } = req.body || {};
      const lat = Number(latitude);
      const lng = Number(longitude);
      if (!name || !address || !city || !state || Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        res.status(400).json({ error: 'Name, full address, city, state, and valid GPS coordinates are required.' });
        return;
      }
      const ins = await db.execute(
        'INSERT INTO locations (name, address, city, state, latitude, longitude, area_hectares, soil_type, added_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [name.trim(), address.trim(), city.trim(), state.trim(), lat, lng, Number(area_hectares || 1), soil_type || 'Loamy', req.user!.id]
      );
      const created = await db.query('SELECT * FROM locations WHERE id = ?', [ins.insertId]);
      res.status(201).json({ location: created.rows[0] });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.put('/api/locations/:id', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { name, address, city, state, latitude, longitude, area_hectares, soil_type } = req.body || {};
      const lat = Number(latitude);
      const lng = Number(longitude);
      if (!name || !address || Number.isNaN(lat) || Number.isNaN(lng)) {
        res.status(400).json({ error: 'Valid location details and coordinates are required.' });
        return;
      }
      await db.execute(
        'UPDATE locations SET name = ?, address = ?, city = ?, state = ?, latitude = ?, longitude = ?, area_hectares = ?, soil_type = ? WHERE id = ?',
        [name.trim(), address.trim(), city?.trim() || '', state?.trim() || '', lat, lng, Number(area_hectares || 1), soil_type || 'Loamy', id]
      );
      const updated = await db.query('SELECT * FROM locations WHERE id = ?', [id]);
      res.json({ location: updated.rows[0] });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/locations/:id', requireAuth, requireRole('admin'), async (req, res) => {
    await db.execute('DELETE FROM locations WHERE id = ?', [Number(req.params.id)]);
    res.json({ ok: true });
  });

  // ============================
  // PLANTATION DRIVES ENDPOINTS
  // ============================
  app.get('/api/drives', optionalAuth, async (req, res) => {
    try {
      const isAdmin = req.user?.role === 'admin';
      const whereClause = isAdmin ? '' : "WHERE d.status IN ('published', 'completed')";
      const result = await db.query(
        `SELECT d.*,
                (SELECT COUNT(*) FROM Volunteer_Registrations vr WHERE vr.drive_id = d.id AND vr.status = 'registered') AS volunteer_count,
                (SELECT COUNT(*) FROM Trees t WHERE t.drive_id = d.id) AS trees_registered,
                (SELECT COUNT(DISTINCT tmr.tree_id) FROM Tree_Monitoring_Records tmr JOIN Trees t ON tmr.tree_id = t.id WHERE t.drive_id = d.id) AS trees_monitored
         FROM Plantation_Drives d
         ${whereClause}
         ORDER BY d.drive_date DESC, d.id DESC`
      );

      const myJoined = new Set<number>();
      if (req.user) {
        const regs = await db.query(
          "SELECT drive_id FROM Volunteer_Registrations WHERE user_id = ? AND status = 'registered'",
          [req.user.id]
        );
        for (const r of regs.rows) {
          myJoined.add(Number(r.drive_id));
        }
      }

      const drives = result.rows.map((d) => ({
        ...d,
        volunteer_count: Number(d.volunteer_count || 0),
        volunteer_capacity: Number(d.volunteer_capacity || 0),
        available_slots: Math.max(0, Number(d.volunteer_capacity || 0) - Number(d.volunteer_count || 0)),
        trees_registered: Number(d.trees_registered || 0),
        trees_monitored: Number(d.trees_monitored || 0),
        joined: myJoined.has(Number(d.id)),
      }));

      res.json({ drives });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/drives', requireAuth, requireRole('admin'), upload.single('image'), async (req, res) => {
    try {
      const body = req.body || {};
      const title = String(body.title || '').trim();
      const drive_date = String(body.drive_date || '').trim();
      const drive_time = String(body.drive_time || '08:00').trim();
      const location_id = body.location_id ? Number(body.location_id) : null;
      let location_name = String(body.location_name || '').trim();
      let lat = Number(body.latitude);
      let lng = Number(body.longitude);

      if (location_id && (!location_name || Number.isNaN(lat) || Number.isNaN(lng))) {
        const locRow = await db.query('SELECT * FROM locations WHERE id = ?', [location_id]);
        if (locRow.rows[0]) {
          location_name = location_name || locRow.rows[0].name;
          if (Number.isNaN(lat)) lat = Number(locRow.rows[0].latitude);
          if (Number.isNaN(lng)) lng = Number(locRow.rows[0].longitude);
        }
      }

      if (!title || !drive_date || !location_name || Number.isNaN(lat) || Number.isNaN(lng)) {
        res.status(400).json({ error: 'Drive title, date, location, and GPS coordinates are required.' });
        return;
      }

      const uploadedImg = safeUploadedUrl(req.file);
      const image_url = uploadedImg || body.image_url || '/src/assets/images/sapling_planting_drive_1797397339404.jpg';
      const drive_code = `DRV-${100 + Math.floor(Math.random() * 899)}-${Date.now().toString().slice(-3)}`;
      const status = ['draft', 'published', 'cancelled', 'completed'].includes(body.status) ? body.status : 'published';

      const ins = await db.execute(
        `INSERT INTO Plantation_Drives
         (drive_code, title, description, drive_date, drive_time, location_id, location_name, latitude, longitude, target_trees, species, volunteer_capacity, instructions, image_url, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          drive_code,
          title,
          body.description || '',
          drive_date,
          drive_time,
          location_id,
          location_name,
          lat,
          lng,
          Math.max(1, Number(body.target_trees || 100)),
          String(body.species || 'Neem').trim(),
          Math.max(1, Number(body.volunteer_capacity || 50)),
          body.instructions || '',
          image_url,
          status,
          req.user!.id,
        ]
      );
      const created = await db.query('SELECT * FROM Plantation_Drives WHERE id = ?', [ins.insertId]);
      res.status(201).json({ drive: created.rows[0] });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.put('/api/drives/:id', requireAuth, requireRole('admin'), upload.single('image'), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const existing = await db.query('SELECT * FROM Plantation_Drives WHERE id = ?', [id]);
      const drv = existing.rows[0];
      if (!drv) {
        res.status(404).json({ error: 'Plantation drive not found.' });
        return;
      }
      const b = req.body || {};
      const uploadedImg = safeUploadedUrl(req.file);
      const nextStatus = b.status && ['draft', 'published', 'cancelled', 'completed'].includes(b.status) ? b.status : drv.status;

      await db.execute(
        `UPDATE Plantation_Drives
         SET title = ?, description = ?, drive_date = ?, drive_time = ?, location_id = ?, location_name = ?,
             latitude = ?, longitude = ?, target_trees = ?, species = ?, volunteer_capacity = ?,
             instructions = ?, image_url = ?, status = ?
         WHERE id = ?`,
        [
          b.title !== undefined ? String(b.title).trim() : drv.title,
          b.description !== undefined ? b.description : drv.description,
          b.drive_date !== undefined ? b.drive_date : drv.drive_date,
          b.drive_time !== undefined ? b.drive_time : drv.drive_time,
          b.location_id !== undefined ? (b.location_id ? Number(b.location_id) : null) : drv.location_id,
          b.location_name !== undefined ? String(b.location_name).trim() : drv.location_name,
          b.latitude !== undefined ? Number(b.latitude) : drv.latitude,
          b.longitude !== undefined ? Number(b.longitude) : drv.longitude,
          b.target_trees !== undefined ? Math.max(1, Number(b.target_trees)) : drv.target_trees,
          b.species !== undefined ? String(b.species).trim() : drv.species,
          b.volunteer_capacity !== undefined ? Math.max(1, Number(b.volunteer_capacity)) : drv.volunteer_capacity,
          b.instructions !== undefined ? b.instructions : drv.instructions,
          uploadedImg || b.image_url || drv.image_url,
          nextStatus,
          id,
        ]
      );
      const updated = await db.query('SELECT * FROM Plantation_Drives WHERE id = ?', [id]);
      res.json({ drive: updated.rows[0] });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/drives/:id', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const driveId = Number(req.params.id);
      await db.execute('DELETE FROM Plantation_Drives WHERE id = ?', [driveId]);
      await recalculateAllCarbonOffsets('drive_deleted', req.user!.id, `Deleted plantation drive #${driveId}`);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/drives/:id/volunteers', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const driveId = Number(req.params.id);
      const result = await db.query(
        `SELECT vr.id, vr.status, vr.registered_at, u.id AS user_id, u.name, u.email, u.phone, u.organization,
                (SELECT COUNT(*) FROM Trees t WHERE t.drive_id = vr.drive_id AND t.volunteer_id = u.id) AS trees_added,
                (SELECT COUNT(*) FROM Tree_Monitoring_Records tmr JOIN Trees t ON tmr.tree_id = t.id WHERE t.drive_id = vr.drive_id AND tmr.volunteer_id = u.id) AS monitoring_updates
         FROM Volunteer_Registrations vr
         JOIN users u ON vr.user_id = u.id
         WHERE vr.drive_id = ? AND vr.status = 'registered'
         ORDER BY vr.registered_at DESC`,
        [driveId]
      );
      res.json({ volunteers: result.rows });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Volunteer joins a published drive (prevents duplicate & checks capacity)
  app.post('/api/drives/:id/join', requireAuth, async (req, res) => {
    try {
      const driveId = Number(req.params.id);
      const drvRes = await db.query('SELECT * FROM Plantation_Drives WHERE id = ?', [driveId]);
      const drv = drvRes.rows[0];
      if (!drv) {
        res.status(404).json({ error: 'Plantation drive not found.' });
        return;
      }
      if (drv.status !== 'published') {
        res.status(400).json({ error: 'Only published plantation drives can be joined.' });
        return;
      }

      const existing = await db.query(
        'SELECT id, status FROM Volunteer_Registrations WHERE drive_id = ? AND user_id = ?',
        [driveId, req.user!.id]
      );
      if (existing.rows[0]?.status === 'registered') {
        res.status(409).json({ error: 'You have already joined this plantation drive.' });
        return;
      }

      const countRes = await db.query(
        "SELECT COUNT(*) as c FROM Volunteer_Registrations WHERE drive_id = ? AND status = 'registered'",
        [driveId]
      );
      if (Number(countRes.rows[0]?.c || 0) >= Number(drv.volunteer_capacity)) {
        res.status(400).json({ error: 'This plantation drive has reached full volunteer capacity.' });
        return;
      }

      if (existing.rows[0]) {
        await db.execute("UPDATE Volunteer_Registrations SET status = 'registered' WHERE id = ?", [existing.rows[0].id]);
      } else {
        await db.execute(
          "INSERT INTO Volunteer_Registrations (drive_id, user_id, status) VALUES (?, ?, 'registered')",
          [driveId, req.user!.id]
        );
      }

      res.status(201).json({ ok: true, message: `Successfully registered for ${drv.title}.` });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/drives/:id/join', requireAuth, async (req, res) => {
    try {
      await db.execute("UPDATE Volunteer_Registrations SET status = 'cancelled' WHERE drive_id = ? AND user_id = ?", [
        Number(req.params.id),
        req.user!.id,
      ]);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // ============================
  // TREES & MONITORING ENDPOINTS
  // ============================
  const TREE_SELECT_SQL = `SELECT t.*, d.title AS drive_title, d.drive_code, d.status AS drive_status,
            u.name AS added_by_name, u.email AS added_by_email,
            (SELECT COUNT(*) FROM Tree_Monitoring_Records tmr WHERE tmr.tree_id = t.id) AS monitoring_count,
            (SELECT tmr.monitoring_date FROM Tree_Monitoring_Records tmr WHERE tmr.tree_id = t.id ORDER BY tmr.monitoring_date DESC, tmr.id DESC LIMIT 1) AS last_monitored_date,
            (SELECT COALESCE(NULLIF(tmr.observations, ''), tmr.notes) FROM Tree_Monitoring_Records tmr WHERE tmr.tree_id = t.id ORDER BY tmr.monitoring_date DESC, tmr.id DESC LIMIT 1) AS latest_notes,
            (SELECT tmr.maintenance_notes FROM Tree_Monitoring_Records tmr WHERE tmr.tree_id = t.id ORDER BY tmr.monitoring_date DESC, tmr.id DESC LIMIT 1) AS latest_maintenance_notes,
            (SELECT mu.name FROM Tree_Monitoring_Records tmr LEFT JOIN users mu ON tmr.volunteer_id = mu.id WHERE tmr.tree_id = t.id ORDER BY tmr.monitoring_date DESC, tmr.id DESC LIMIT 1) AS last_updated_by_name,
            COALESCE((SELECT tp.photo_url FROM Tree_Photos tp WHERE tp.tree_id = t.id ORDER BY tp.id DESC LIMIT 1), t.photo_url) AS latest_photo_url
     FROM Trees t
     JOIN Plantation_Drives d ON t.drive_id = d.id
     LEFT JOIN users u ON t.volunteer_id = u.id`;

  function serializeTreeRow(row: any) {
    if (!row) return null;
    const treeId = Number(row.id);
    const treeUid = String(row.tree_uid);
    const plantationSpot = row.plantation_spot || row.location_name;
    const qrCodeUrl = row.qr_code_url || `/uploads/qr/${treeUid}.png`;
    const publicPassportUrl = row.public_passport_url || buildPublicPassportPath(treeUid);
    return {
      ...row,
      id: treeId,
      tree_id: treeId,
      drive_id: Number(row.drive_id),
      volunteer_id: row.volunteer_id !== null && row.volunteer_id !== undefined ? Number(row.volunteer_id) : null,
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
      monitoring_count: row.monitoring_count !== undefined ? Number(row.monitoring_count) : undefined,
      plantation_spot: plantationSpot,
      qr_code_url: qrCodeUrl,
      public_passport_url: publicPassportUrl,
    };
  }

  async function fetchSingleTree(treeId: number, runner: DbRunner = db) {
    const res = await runner.query(`${TREE_SELECT_SQL} WHERE t.id = ?`, [treeId]);
    return serializeTreeRow(res.rows[0]);
  }

  app.get('/api/trees', optionalAuth, async (req, res) => {
    try {
      const conditions: string[] = [];
      const params: any[] = [];

      if (req.query.drive_id) {
        conditions.push('t.drive_id = ?');
        params.push(Number(req.query.drive_id));
      }
      if (req.query.volunteer_id) {
        conditions.push('t.volunteer_id = ?');
        params.push(Number(req.query.volunteer_id));
      }
      if (req.query.species) {
        conditions.push('t.species = ?');
        params.push(String(req.query.species));
      }
      if (req.query.condition) {
        const rawFilterCond = String(req.query.condition).trim();
        const mappedCond =
          rawFilterCond === 'Dead'
            ? 'Not Surviving'
            : rawFilterCond === 'At Risk'
            ? 'Needs Attention'
            : rawFilterCond;
        conditions.push('t.current_condition = ?');
        params.push(mappedCond);
      }
      if (req.query.location) {
        conditions.push('(LOWER(t.location_name) LIKE ? OR LOWER(COALESCE(t.plantation_spot, \'\')) LIKE ?)');
        const locLike = `%${String(req.query.location).toLowerCase()}%`;
        params.push(locLike, locLike);
      }
      if (req.query.date_from) {
        conditions.push('t.planting_date >= ?');
        params.push(String(req.query.date_from));
      }
      if (req.query.date_to) {
        conditions.push('t.planting_date <= ?');
        params.push(String(req.query.date_to));
      }
      if (req.query.monitoring_date) {
        conditions.push(
          'EXISTS (SELECT 1 FROM Tree_Monitoring_Records tmr WHERE tmr.tree_id = t.id AND tmr.monitoring_date = ?)'
        );
        params.push(String(req.query.monitoring_date));
      }
      if (req.query.mine === '1' && req.user) {
        conditions.push(
          "t.drive_id IN (SELECT vr.drive_id FROM Volunteer_Registrations vr WHERE vr.user_id = ? AND vr.status = 'registered')"
        );
        params.push(req.user.id);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const treesRes = await db.query(
        `${TREE_SELECT_SQL} ${whereClause} ORDER BY t.updated_at DESC, t.id DESC`,
        params
      );

      res.json({ trees: treesRes.rows.map((r) => serializeTreeRow(r)) });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Public QR Code Tree Info endpoint
  app.get('/api/trees/public/:treeUid', async (req, res) => {
    try {
      const uid = String(req.params.treeUid || '').trim();
      const treeRes = await db.query(
        `SELECT t.*, d.title AS drive_title, d.drive_code, d.drive_date,
                u.name AS added_by_name
         FROM Trees t
         JOIN Plantation_Drives d ON t.drive_id = d.id
         LEFT JOIN users u ON t.volunteer_id = u.id
         WHERE t.tree_uid = ?`,
        [uid]
      );
      const rawTree = treeRes.rows[0];
      if (!rawTree) {
        res.status(404).json({ error: 'Tree record not found.' });
        return;
      }
      const tree = serializeTreeRow(rawTree);

      const historyRes = await db.query(
        `SELECT tmr.*, u.name AS volunteer_name
         FROM Tree_Monitoring_Records tmr
         LEFT JOIN users u ON tmr.volunteer_id = u.id
         WHERE tmr.tree_id = ?
         ORDER BY tmr.monitoring_date DESC, tmr.id DESC`,
        [tree.id]
      );

      const photosRes = await db.query(
        `SELECT tp.*, u.name AS uploader_name
         FROM Tree_Photos tp
         LEFT JOIN users u ON tp.uploaded_by = u.id
         WHERE tp.tree_id = ?
         ORDER BY tp.id DESC`,
        [tree.id]
      );

      res.json({
        tree,
        history: historyRes.rows,
        photos: photosRes.rows,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/trees/:id/history', async (req, res) => {
    try {
      const id = Number(req.params.id);
      const historyRes = await db.query(
        `SELECT tmr.*, u.name AS volunteer_name, u.email AS volunteer_email
         FROM Tree_Monitoring_Records tmr
         LEFT JOIN users u ON tmr.volunteer_id = u.id
         WHERE tmr.tree_id = ?
         ORDER BY tmr.monitoring_date DESC, tmr.id DESC`,
        [id]
      );
      const photosRes = await db.query(
        `SELECT tp.*, u.name AS uploader_name
         FROM Tree_Photos tp
         LEFT JOIN users u ON tp.uploaded_by = u.id
         WHERE tp.tree_id = ?
         ORDER BY tp.id DESC`,
        [id]
      );
      res.json({ history: historyRes.rows, photos: photosRes.rows });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Register a new tree under a joined plantation drive (Authorized Volunteer or Admin)
  app.post('/api/trees', requireAuth, upload.single('photo'), async (req, res) => {
    const uploadedPhotoDiskPath = req.file ? path.resolve(uploadsDir, req.file.filename) : null;
    let qrDiskPath: string | null = null;

    try {
      const b = req.body || {};
      const driveId = Number(b.drive_id);
      if (!driveId || Number.isNaN(driveId)) {
        removeFileQuietly(uploadedPhotoDiskPath);
        res.status(400).json({ success: false, error: 'Please select a valid joined plantation drive.' });
        return;
      }

      if (req.user!.role !== 'admin') {
        const reg = await db.query(
          "SELECT id FROM Volunteer_Registrations WHERE drive_id = ? AND user_id = ? AND status = 'registered'",
          [driveId, req.user!.id]
        );
        if (!reg.rows[0]) {
          removeFileQuietly(uploadedPhotoDiskPath);
          res.status(403).json({
            success: false,
            error: 'You must join this plantation drive before registering or monitoring trees.',
          });
          return;
        }
      }

      const drvRes = await db.query('SELECT * FROM Plantation_Drives WHERE id = ?', [driveId]);
      const drv = drvRes.rows[0];
      if (!drv) {
        removeFileQuietly(uploadedPhotoDiskPath);
        res.status(404).json({ success: false, error: 'Selected plantation drive not found.' });
        return;
      }

      const treeName = String(b.tree_name || '').trim();
      const species = String(b.species || '').trim();
      const scientificName =
        String(b.scientific_name || '').trim() || SPECIES_RATES[species]?.scientific || 'Native flora';
      const plantingDate = String(b.planting_date || '').trim();
      const plantationSpot = String(b.plantation_spot || b.location_name || drv.location_name).trim();
      const locationName = String(b.location_name || plantationSpot || drv.location_name).trim();
      const rawLat = b.latitude !== undefined && String(b.latitude).trim() !== '' ? Number(b.latitude) : Number.NaN;
      const rawLng = b.longitude !== undefined && String(b.longitude).trim() !== '' ? Number(b.longitude) : Number.NaN;
      const lat = Number.isNaN(rawLat) ? Number(drv.latitude) : rawLat;
      const lng = Number.isNaN(rawLng) ? Number(drv.longitude) : rawLng;
      const rawCondition = String(b.initial_condition || b.current_condition || 'Healthy').trim();
      const condition =
        rawCondition === 'Dead' || rawCondition === 'Not Surviving'
          ? 'Not Surviving'
          : rawCondition === 'At Risk' || rawCondition === 'Needs Attention'
          ? 'Needs Attention'
          : 'Healthy';
      const maintenanceNotes = String(b.maintenance_notes || b.notes || '').trim();

      if (!treeName) {
        removeFileQuietly(uploadedPhotoDiskPath);
        res.status(400).json({ success: false, error: 'Tree name / tag label is required.' });
        return;
      }
      if (!species) {
        removeFileQuietly(uploadedPhotoDiskPath);
        res.status(400).json({ success: false, error: 'Tree species is required.' });
        return;
      }
      if (!plantationSpot) {
        removeFileQuietly(uploadedPhotoDiskPath);
        res.status(400).json({ success: false, error: 'Plantation Spot / Zone is required.' });
        return;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(plantingDate)) {
        removeFileQuietly(uploadedPhotoDiskPath);
        res.status(400).json({ success: false, error: 'Valid planting date (YYYY-MM-DD) is required.' });
        return;
      }
      if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        removeFileQuietly(uploadedPhotoDiskPath);
        res.status(400).json({
          success: false,
          error: 'Valid GPS latitude (-90 to 90) and longitude (-180 to 180) are required.',
        });
        return;
      }

      const photoUrl = safeUploadedUrl(req.file);
      const origin = resolveRequestOrigin(req);

      const createdTree = await db.transaction(async (tx) => {
        // Prevent duplicate tree tag registration within the same drive atomically
        const dupTree = await tx.query(
          'SELECT id, tree_uid FROM Trees WHERE drive_id = ? AND LOWER(tree_name) = LOWER(?)',
          [driveId, treeName]
        );
        if (dupTree.rows[0]) {
          const dupErr: any = new Error(
            `A tree named "${treeName}" is already registered in this drive (${dupTree.rows[0].tree_uid}). Please enter a unique tag label.`
          );
          dupErr.status = 409;
          throw dupErr;
        }

        const maxRes = await tx.query('SELECT COALESCE(MAX(id), 0) AS max_id FROM Trees');
        const seq = 1001 + Number(maxRes.rows[0]?.max_id || 0);
        const treeUid = `GT360-T-${seq}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        const publicPassportUrl = buildPublicPassportPath(treeUid);
        const qrTargetUrl = `${origin}${publicPassportUrl}`;

        const qrResult = await generateTreeQrPng(treeUid, qrTargetUrl);
        qrDiskPath = qrResult.diskPath;
        const qrCodeUrl = qrResult.qrUrl;

        const ageCategory = deriveAgeCategory(plantingDate, b.age_category ? String(b.age_category).trim() : null);
        const baselineNotes = maintenanceNotes || 'Initial planting and baseline registration.';
        const ins = await tx.execute(
          `INSERT INTO Trees
           (tree_uid, drive_id, volunteer_id, tree_name, species, scientific_name, planting_date, location_name, plantation_spot, latitude, longitude, initial_condition, current_condition, age_category, photo_url, qr_code_url, public_passport_url, maintenance_notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            treeUid,
            driveId,
            req.user!.id,
            treeName,
            species,
            scientificName,
            plantingDate,
            locationName,
            plantationSpot,
            lat,
            lng,
            condition,
            condition,
            ageCategory,
            photoUrl,
            qrCodeUrl,
            publicPassportUrl,
            baselineNotes,
          ]
        );

        let treeId = Number(ins.insertId || 0);
        if (!treeId) {
          const lookup = await tx.query('SELECT id FROM Trees WHERE tree_uid = ?', [treeUid]);
          treeId = Number(lookup.rows[0]?.id || 0);
        }
        if (!treeId) {
          throw new Error('Database insert succeeded without returning tree ID.');
        }

        const recIns = await tx.execute(
          `INSERT INTO Tree_Monitoring_Records
           (tree_id, volunteer_id, monitoring_date, tree_condition, photograph_url, observations, maintenance_notes, notes, latitude, longitude)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            treeId,
            req.user!.id,
            plantingDate,
            condition,
            photoUrl,
            'Initial sapling planting & GPS tagging.',
            baselineNotes,
            baselineNotes,
            lat,
            lng,
          ]
        );

        if (photoUrl) {
          await tx.execute(
            'INSERT INTO Tree_Photos (tree_id, monitoring_record_id, uploaded_by, photo_url, caption) VALUES (?, ?, ?, ?, ?)',
            [treeId, recIns.insertId || null, req.user!.id, photoUrl, b.caption || `${treeName} baseline photo`]
          );
        }

        await recalculateTreeCarbonOffset(treeId, 'tree_registered', req.user!.id, {
          runner: tx,
          notes: `Registered ${treeUid} (${species}, ${ageCategory}, ${condition})`,
        });

        const record = await fetchSingleTree(treeId, tx);
        if (!record || !record.tree_id || !record.tree_uid || !record.qr_code_url || !record.public_passport_url) {
          throw new Error('Failed to verify complete tree & QR record after database insertion.');
        }
        return record;
      });

      res.status(201).json({
        success: true,
        message: 'Tree registered successfully',
        tree_id: createdTree.tree_id,
        tree_uid: createdTree.tree_uid,
        tree_name: createdTree.tree_name,
        species: createdTree.species,
        scientific_name: createdTree.scientific_name,
        drive_id: createdTree.drive_id,
        volunteer_id: createdTree.volunteer_id,
        planting_date: createdTree.planting_date,
        latitude: createdTree.latitude,
        longitude: createdTree.longitude,
        plantation_spot: createdTree.plantation_spot,
        initial_condition: createdTree.initial_condition,
        photo_url: createdTree.photo_url,
        qr_code_url: createdTree.qr_code_url,
        public_passport_url: createdTree.public_passport_url,
        created_at: createdTree.created_at,
        tree: createdTree,
      });
    } catch (err: any) {
      removeFileQuietly(uploadedPhotoDiskPath);
      removeFileQuietly(qrDiskPath);
      const status = typeof err?.status === 'number' ? err.status : 500;
      res.status(status).json({ success: false, error: err?.message || 'Tree registration failed.' });
    }
  });

  // Admin edit/correct core tree metadata
  app.put('/api/trees/:id', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const existing = await db.query('SELECT * FROM Trees WHERE id = ?', [id]);
      const t = existing.rows[0];
      if (!t) {
        res.status(404).json({ error: 'Tree not found.' });
        return;
      }
      const b = req.body || {};
      const rawNextCond = String(b.current_condition || '').trim();
      const nextCondition =
        rawNextCond === 'Dead' || rawNextCond === 'Not Surviving'
          ? 'Not Surviving'
          : rawNextCond === 'At Risk' || rawNextCond === 'Needs Attention'
          ? 'Needs Attention'
          : rawNextCond === 'Healthy'
          ? 'Healthy'
          : t.current_condition;
      const nextLat = b.latitude !== undefined ? Number(b.latitude) : Number(t.latitude);
      const nextLng = b.longitude !== undefined ? Number(b.longitude) : Number(t.longitude);
      if (Number.isNaN(nextLat) || Number.isNaN(nextLng) || nextLat < -90 || nextLat > 90 || nextLng < -180 || nextLng > 180) {
        res.status(400).json({ error: 'Valid GPS coordinates are required.' });
        return;
      }
      const nextLocationName =
        b.location_name !== undefined ? String(b.location_name).trim() : t.location_name;
      const nextPlantationSpot =
        b.plantation_spot !== undefined
          ? String(b.plantation_spot).trim()
          : b.location_name !== undefined
          ? nextLocationName
          : t.plantation_spot || t.location_name;

      const nextPlantingDate = b.planting_date !== undefined ? b.planting_date : t.planting_date;
      const nextAgeCategory = deriveAgeCategory(
        nextPlantingDate,
        b.age_category !== undefined ? String(b.age_category).trim() : t.age_category
      );

      await db.execute(
        `UPDATE Trees
         SET tree_name = ?, species = ?, scientific_name = ?, planting_date = ?, location_name = ?, plantation_spot = ?,
             latitude = ?, longitude = ?, current_condition = ?, age_category = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [
          b.tree_name !== undefined ? String(b.tree_name).trim() : t.tree_name,
          b.species !== undefined ? String(b.species).trim() : t.species,
          b.scientific_name !== undefined ? String(b.scientific_name).trim() : t.scientific_name,
          nextPlantingDate,
          nextLocationName,
          nextPlantationSpot,
          nextLat,
          nextLng,
          nextCondition,
          nextAgeCategory,
          id,
        ]
      );
      if (b.current_condition && b.current_condition !== t.current_condition) {
        await db.execute(
          `INSERT INTO Tree_Monitoring_Records
           (tree_id, volunteer_id, monitoring_date, tree_condition, observations, maintenance_notes, notes, latitude, longitude)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            req.user!.id,
            new Date().toISOString().slice(0, 10),
            nextCondition,
            `Admin condition update to ${nextCondition}`,
            '',
            `Admin condition update to ${nextCondition}`,
            nextLat,
            nextLng,
          ]
        );
      }
      await recalculateTreeCarbonOffset(id, 'tree_updated', req.user!.id, {
        notes: `Admin updated ${t.tree_uid} (${nextAgeCategory}, ${nextCondition})`,
      });
      const updated = await fetchSingleTree(id);
      res.json({ tree: updated });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Add monitoring update to an existing tree (Authorized joined Volunteer or Admin)
  app.post('/api/trees/:id/monitor', requireAuth, upload.single('photo'), async (req, res) => {
    try {
      const treeId = Number(req.params.id);
      const treeRes = await db.query('SELECT * FROM Trees WHERE id = ?', [treeId]);
      const tree = treeRes.rows[0];
      if (!tree) {
        res.status(404).json({ error: 'Tree not found.' });
        return;
      }

      if (req.user!.role !== 'admin') {
        const reg = await db.query(
          "SELECT id FROM Volunteer_Registrations WHERE drive_id = ? AND user_id = ? AND status = 'registered'",
          [tree.drive_id, req.user!.id]
        );
        if (!reg.rows[0]) {
          res.status(403).json({ error: 'Only volunteers who joined this drive can submit monitoring updates for its trees.' });
          return;
        }
      }

      const b = req.body || {};
      const monitoringDate = String(b.monitoring_date || new Date().toISOString().slice(0, 10)).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(monitoringDate)) {
        res.status(400).json({ error: 'Valid monitoring date (YYYY-MM-DD) is required.' });
        return;
      }
      const rawCond = String(b.tree_condition || '').trim();
      const condition =
        rawCond === 'Dead' || rawCond === 'Not Surviving'
          ? 'Not Surviving'
          : rawCond === 'At Risk' || rawCond === 'Needs Attention'
          ? 'Needs Attention'
          : rawCond === 'Healthy'
          ? 'Healthy'
          : tree.current_condition;
      const lat = b.latitude !== undefined && String(b.latitude).trim() !== '' ? Number(b.latitude) : Number(tree.latitude);
      const lng = b.longitude !== undefined && String(b.longitude).trim() !== '' ? Number(b.longitude) : Number(tree.longitude);
      if (Number.isNaN(lat) || Number.isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        res.status(400).json({ error: 'Valid GPS coordinates are required.' });
        return;
      }
      const rawObs = String(b.observations || b.notes || '').trim();
      const observations =
        rawCond === 'At Risk' && !/at risk/i.test(rawObs)
          ? `[At Risk] ${rawObs || 'Tree flagged as At Risk during monitoring.'}`
          : rawObs;
      const maintenanceNotes = String(b.maintenance_notes || '').trim();
      const combinedNotes = [observations, maintenanceNotes].filter(Boolean).join(' · ') || 'Routine monitoring update.';
      const photoUrl = safeUploadedUrl(req.file);

      const recIns = await db.execute(
        `INSERT INTO Tree_Monitoring_Records (tree_id, volunteer_id, monitoring_date, tree_condition, photograph_url, observations, maintenance_notes, notes, latitude, longitude)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          treeId,
          req.user!.id,
          monitoringDate,
          condition,
          photoUrl,
          observations || combinedNotes,
          maintenanceNotes,
          combinedNotes,
          lat,
          lng,
        ]
      );

      await db.execute(
        `UPDATE Trees
         SET current_condition = ?,
             latitude = ?,
             longitude = ?,
             photo_url = COALESCE(?, photo_url),
             maintenance_notes = COALESCE(NULLIF(?, ''), maintenance_notes),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [condition, lat, lng, photoUrl, maintenanceNotes, treeId]
      );

      if (photoUrl) {
        await db.execute(
          'INSERT INTO Tree_Photos (tree_id, monitoring_record_id, uploaded_by, photo_url, caption) VALUES (?, ?, ?, ?, ?)',
          [treeId, recIns.insertId || null, req.user!.id, photoUrl, b.caption || `Monitoring update (${monitoringDate})`]
        );
      }

      await recalculateTreeCarbonOffset(treeId, photoUrl ? 'monitoring_and_photo_updated' : 'monitoring_updated', req.user!.id, {
        notes: `Monitoring update on ${monitoringDate}: ${tree.tree_uid} -> ${condition}`,
      });

      const updatedTree = await fetchSingleTree(treeId);
      res.status(201).json({ tree: updatedTree, monitoring_record_id: recIns.insertId });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // ============================
  // DRIVE SURVIVAL REPORTS & VOLUNTEER STATS
  // ============================
  app.get('/api/survival-reports', optionalAuth, async (req, res) => {
    try {
      const conditions: string[] = [];
      const params: any[] = [];
      if (req.query.drive_id) {
        conditions.push('sr.drive_id = ?');
        params.push(Number(req.query.drive_id));
      }
      if (req.query.volunteer_id) {
        conditions.push('sr.volunteer_id = ?');
        params.push(Number(req.query.volunteer_id));
      }
      if (req.query.mine === '1' && req.user) {
        conditions.push('sr.volunteer_id = ?');
        params.push(req.user.id);
      }
      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const rows = await db.query(
        `SELECT sr.*, d.title AS drive_title, d.drive_code, d.location_name,
                u.name AS volunteer_name, u.email AS volunteer_email
         FROM Drive_Survival_Reports sr
         JOIN Plantation_Drives d ON sr.drive_id = d.id
         JOIN users u ON sr.volunteer_id = u.id
         ${whereClause}
         ORDER BY sr.monitoring_date DESC, sr.id DESC`,
        params
      );
      res.json({ reports: rows.rows });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/survival-reports', requireAuth, upload.single('photo'), async (req, res) => {
    try {
      const b = req.body || {};
      const driveId = Number(b.drive_id);
      if (!driveId || Number.isNaN(driveId)) {
        res.status(400).json({ error: 'Please select a plantation drive.' });
        return;
      }

      if (req.user!.role !== 'admin') {
        const reg = await db.query(
          "SELECT id FROM Volunteer_Registrations WHERE drive_id = ? AND user_id = ? AND status = 'registered'",
          [driveId, req.user!.id]
        );
        if (!reg.rows[0]) {
          res.status(403).json({ error: 'You must join this plantation drive before submitting survival updates.' });
          return;
        }
      }

      const drvRes = await db.query('SELECT id, title FROM Plantation_Drives WHERE id = ?', [driveId]);
      if (!drvRes.rows[0]) {
        res.status(404).json({ error: 'Plantation drive not found.' });
        return;
      }

      const planted = Number(b.total_trees_planted);
      const alive = Number(b.total_trees_alive || 0);
      const dead = Number(b.total_trees_dead || 0);
      const attention = Number(b.total_trees_needing_attention || 0);
      const monitoringDate = String(b.monitoring_date || new Date().toISOString().slice(0, 10)).trim();
      const notes = String(b.notes || '').trim();

      if (!Number.isInteger(planted) || planted <= 0) {
        res.status(400).json({ error: 'Total trees planted must be a positive whole number.' });
        return;
      }
      if (
        !Number.isInteger(alive) || alive < 0 ||
        !Number.isInteger(dead) || dead < 0 ||
        !Number.isInteger(attention) || attention < 0
      ) {
        res.status(400).json({ error: 'Alive, dead, and needing attention counts must be zero or positive integers.' });
        return;
      }
      if (alive + dead + attention > planted) {
        res.status(400).json({
          error: `Alive (${alive}) + Dead (${dead}) + Needs Attention (${attention}) = ${alive + dead + attention} cannot exceed Total Trees Planted (${planted}).`,
        });
        return;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(monitoringDate)) {
        res.status(400).json({ error: 'Valid monitoring date (YYYY-MM-DD) is required.' });
        return;
      }

      const unclassified = planted - (alive + dead + attention);
      const photoUrl = safeUploadedUrl(req.file);

      const ins = await db.execute(
        `INSERT INTO Drive_Survival_Reports
         (drive_id, volunteer_id, total_trees_planted, total_trees_alive, total_trees_dead, total_trees_needing_attention, unclassified_trees, monitoring_date, notes, photo_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [driveId, req.user!.id, planted, alive, dead, attention, unclassified, monitoringDate, notes, photoUrl]
      );

      const created = await db.query(
        `SELECT sr.*, d.title AS drive_title, d.drive_code, d.location_name,
                u.name AS volunteer_name, u.email AS volunteer_email
         FROM Drive_Survival_Reports sr
         JOIN Plantation_Drives d ON sr.drive_id = d.id
         JOIN users u ON sr.volunteer_id = u.id
         WHERE sr.id = ?`,
        [ins.insertId]
      );
      res.status(201).json({ report: created.rows[0] });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/monitoring/summary', optionalAuth, async (req, res) => {
    try {
      const drivesRes = await db.query('SELECT id, drive_code, title, location_name, status, drive_date, target_trees FROM Plantation_Drives ORDER BY drive_date DESC');
      const treesRes = await db.query('SELECT id, drive_id, volunteer_id, current_condition FROM Trees');
      const reportsRes = await db.query(
        `SELECT sr.*, u.name AS volunteer_name
         FROM Drive_Survival_Reports sr
         JOIN users u ON sr.volunteer_id = u.id
         ORDER BY sr.monitoring_date DESC, sr.id DESC`
      );
      const volsRes = await db.query(
        `SELECT DISTINCT u.id, u.name, u.email
         FROM users u
         WHERE u.id IN (
           SELECT DISTINCT volunteer_id FROM Trees WHERE volunteer_id IS NOT NULL
           UNION
           SELECT DISTINCT volunteer_id FROM Tree_Monitoring_Records WHERE volunteer_id IS NOT NULL
           UNION
           SELECT DISTINCT volunteer_id FROM Drive_Survival_Reports
           UNION
           SELECT DISTINCT user_id FROM Volunteer_Registrations WHERE status = 'registered'
         )
         ORDER BY u.name ASC`
      );
      const monVolRes = await db.query(
        `SELECT COUNT(DISTINCT volunteer_id) AS c FROM (
           SELECT volunteer_id FROM Trees WHERE volunteer_id IS NOT NULL
           UNION
           SELECT volunteer_id FROM Tree_Monitoring_Records WHERE volunteer_id IS NOT NULL
           UNION
           SELECT volunteer_id FROM Drive_Survival_Reports
         ) sub`
      );

      let joinedIds = new Set<number>();
      if (req.user) {
        const vr = await db.query(
          "SELECT drive_id FROM Volunteer_Registrations WHERE user_id = ? AND status = 'registered'",
          [req.user.id]
        );
        joinedIds = new Set(vr.rows.map((r) => Number(r.drive_id)));
      }

      const computeScope = (driveRows: any[], treeRows: any[], reportRows: any[]) => {
        const treesByDrive = new Map<number, any[]>();
        for (const t of treeRows) {
          const dId = Number(t.drive_id);
          const list = treesByDrive.get(dId) || [];
          list.push(t);
          treesByDrive.set(dId, list);
        }
        const latestReportByDrive = new Map<number, any>();
        const reportCountByDrive = new Map<number, number>();
        for (const r of reportRows) {
          const dId = Number(r.drive_id);
          reportCountByDrive.set(dId, (reportCountByDrive.get(dId) || 0) + 1);
          if (!latestReportByDrive.has(dId)) {
            latestReportByDrive.set(dId, r);
          }
        }

        let totalTreesMonitoring = 0;
        let totalTreesPlanted = 0;
        let totalTreesAlive = 0;
        let totalTreesDead = 0;
        let treesNeedingAttention = 0;
        let unclassifiedTrees = 0;
        let taggedTreesCount = 0;

        const driveBreakdown = driveRows.map((d) => {
          const dId = Number(d.id);
          const dTrees = treesByDrive.get(dId) || [];
          const tagged = dTrees.length;
          const taggedAlive = dTrees.filter((t) => t.current_condition === 'Healthy').length;
          const taggedAttention = dTrees.filter((t) => t.current_condition === 'Needs Attention').length;
          const taggedDead = dTrees.filter((t) => t.current_condition === 'Not Surviving').length;
          const latest = latestReportByDrive.get(dId);

          const planted = latest ? Number(latest.total_trees_planted) : tagged;
          const alive = latest ? Number(latest.total_trees_alive) : taggedAlive;
          const dead = latest ? Number(latest.total_trees_dead) : taggedDead;
          const attention = latest ? Number(latest.total_trees_needing_attention) : taggedAttention;
          const unclassified = latest ? Number(latest.unclassified_trees) : 0;
          const monitoring = Math.max(tagged, planted);

          totalTreesMonitoring += monitoring;
          totalTreesPlanted += planted;
          totalTreesAlive += alive;
          totalTreesDead += dead;
          treesNeedingAttention += attention;
          unclassifiedTrees += unclassified;
          taggedTreesCount += tagged;

          return {
            drive_id: dId,
            drive_code: d.drive_code,
            drive_title: d.title,
            location_name: d.location_name,
            drive_date: d.drive_date,
            status: d.status,
            tagged_trees: tagged,
            total_trees_monitoring: monitoring,
            total_trees_planted: planted,
            total_trees_alive: alive,
            total_trees_dead: dead,
            trees_needing_attention: attention,
            unclassified_trees: unclassified,
            last_survival_date: latest ? latest.monitoring_date : null,
            last_survival_by: latest ? latest.volunteer_name : null,
            survival_updates_count: reportCountByDrive.get(dId) || 0,
          };
        });

        return {
          totalTreesMonitoring,
          totalTreesPlanted,
          totalTreesAlive,
          totalTreesDead,
          treesNeedingAttention,
          unclassifiedTrees,
          taggedTreesCount,
          survivalReportsCount: reportRows.length,
          driveBreakdown,
        };
      };

      const overall = computeScope(drivesRes.rows, treesRes.rows, reportsRes.rows);
      const joinedDrivesRows = drivesRes.rows.filter((d) => joinedIds.has(Number(d.id)));
      const joinedDrives = computeScope(
        joinedDrivesRows,
        treesRes.rows.filter((t) => joinedIds.has(Number(t.drive_id))),
        reportsRes.rows.filter((r) => joinedIds.has(Number(r.drive_id)))
      );

      const myTrees = req.user ? treesRes.rows.filter((t) => Number(t.volunteer_id) === req.user!.id) : [];
      const myReports = req.user ? reportsRes.rows.filter((r) => Number(r.volunteer_id) === req.user!.id) : [];
      const myDriveIds = new Set<number>([
        ...joinedIds,
        ...myTrees.map((t) => Number(t.drive_id)),
        ...myReports.map((r) => Number(r.drive_id)),
      ]);
      const mine = computeScope(
        drivesRes.rows.filter((d) => myDriveIds.has(Number(d.id))),
        myTrees,
        myReports
      );

      res.json({
        overall,
        joinedDrives,
        mine,
        totalVolunteersMonitoring: Number(monVolRes.rows[0]?.c || 0),
        volunteers: volsRes.rows,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Plantation Records (Aggregate portfolio records)
  app.get('/api/plantations', async (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const species = String(req.query.species || '').trim();
    const result = await db.query(
      `SELECT pr.*, l.name AS location_name, l.address AS location_address, l.latitude, l.longitude,
              d.title AS drive_title
       FROM plantation_records pr
       JOIN locations l ON pr.location_id = l.id
       LEFT JOIN Plantation_Drives d ON pr.drive_id = d.id
       ORDER BY pr.planted_date DESC`
    );
    let rows = result.rows.map((r) => ({
      ...r,
      co2_kg: estimateCarbonKg(r),
      survival_pct: r.trees_planted > 0 ? Number((((r.healthy_count + r.unhealthy_count) / r.trees_planted) * 100).toFixed(1)) : 0,
    }));
    if (q) {
      rows = rows.filter((r) =>
        `${r.record_code} ${r.species} ${r.location_name} ${r.organization}`.toLowerCase().includes(q)
      );
    }
    if (species) {
      rows = rows.filter((r) => r.species === species);
    }
    res.json({ records: rows });
  });

  app.post('/api/plantations', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const {
        drive_id,
        location_id,
        species,
        planted_date,
        trees_planted,
        healthy_count,
        unhealthy_count,
        dead_count,
        growth_stage,
        organization,
        notes,
      } = req.body || {};

      const planted = Number(trees_planted);
      const healthy = Number(healthy_count || 0);
      const unhealthy = Number(unhealthy_count || 0);
      const dead = Number(dead_count || 0);
      if (!location_id || !species || !planted_date || !organization || !(planted > 0)) {
        res.status(400).json({ error: 'Location, species, planted date, organization, and positive tree count are required.' });
        return;
      }
      if (healthy < 0 || unhealthy < 0 || dead < 0 || healthy + unhealthy + dead > planted) {
        res.status(400).json({ error: 'Healthy + unhealthy + dead cannot exceed total trees planted.' });
        return;
      }

      const maxRow = await db.query('SELECT COUNT(*) as c FROM plantation_records');
      const code = `TR-${1001 + Number(maxRow.rows[0]?.c || 0) + Math.floor(Math.random() * 90)}`;
      const ins = await db.execute(
        `INSERT INTO plantation_records
         (record_code, drive_id, location_id, species, planted_date, trees_planted, healthy_count, unhealthy_count, dead_count, growth_stage, organization, recorded_by, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          code,
          drive_id ? Number(drive_id) : null,
          Number(location_id),
          species.trim(),
          planted_date,
          planted,
          healthy,
          unhealthy,
          dead,
          growth_stage || 'Sapling',
          organization.trim(),
          req.user!.id,
          notes || '',
        ]
      );
      const created = await db.query('SELECT * FROM plantation_records WHERE id = ?', [ins.insertId]);
      res.status(201).json({ record: created.rows[0] });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.put('/api/plantations/:id', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const existing = await db.query('SELECT * FROM plantation_records WHERE id = ?', [id]);
      const rec = existing.rows[0];
      if (!rec) {
        res.status(404).json({ error: 'Record not found.' });
        return;
      }
      const {
        drive_id,
        location_id,
        species,
        planted_date,
        trees_planted,
        healthy_count,
        unhealthy_count,
        dead_count,
        growth_stage,
        organization,
        notes,
      } = req.body || {};
      const planted = Number(trees_planted ?? rec.trees_planted);
      const healthy = Number(healthy_count ?? rec.healthy_count);
      const unhealthy = Number(unhealthy_count ?? rec.unhealthy_count);
      const dead = Number(dead_count ?? rec.dead_count);
      if (healthy < 0 || unhealthy < 0 || dead < 0 || healthy + unhealthy + dead > planted) {
        res.status(400).json({ error: 'Healthy + unhealthy + dead cannot exceed total trees planted.' });
        return;
      }
      await db.execute(
        `UPDATE plantation_records
         SET drive_id = ?, location_id = ?, species = ?, planted_date = ?, trees_planted = ?,
             healthy_count = ?, unhealthy_count = ?, dead_count = ?, growth_stage = ?, organization = ?, notes = ?
         WHERE id = ?`,
        [
          drive_id !== undefined ? (drive_id ? Number(drive_id) : null) : rec.drive_id,
          location_id ? Number(location_id) : rec.location_id,
          species ?? rec.species,
          planted_date ?? rec.planted_date,
          planted,
          healthy,
          unhealthy,
          dead,
          growth_stage ?? rec.growth_stage,
          organization ?? rec.organization,
          notes ?? rec.notes,
          id,
        ]
      );
      const updated = await db.query('SELECT * FROM plantation_records WHERE id = ?', [id]);
      res.json({ record: updated.rows[0] });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/plantations/:id', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      await db.execute('DELETE FROM plantation_records WHERE id = ?', [Number(req.params.id)]);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // General Site Photographs
  app.get('/api/photos', async (req, res) => {
    try {
      const conditions: string[] = [];
      const params: any[] = [];
      if (req.query.drive_id) {
        conditions.push('p.drive_id = ?');
        params.push(Number(req.query.drive_id));
      }
      if (req.query.location_id) {
        conditions.push('p.location_id = ?');
        params.push(Number(req.query.location_id));
      }
      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const result = await db.query(
        `SELECT p.*, u.name AS uploader_name, d.title AS drive_title, l.name AS location_name
         FROM photos p
         LEFT JOIN users u ON p.uploaded_by = u.id
         LEFT JOIN Plantation_Drives d ON p.drive_id = d.id
         LEFT JOIN locations l ON p.location_id = l.id
         ${where}
         ORDER BY p.created_at DESC`,
        params
      );
      res.json({ photos: result.rows });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/photos', requireAuth, upload.single('photo'), async (req, res) => {
    try {
      const fileUrl = safeUploadedUrl(req.file);
      if (!fileUrl) {
        res.status(400).json({ error: 'Photo file is required (JPEG, PNG, or WebP, max 5MB).' });
        return;
      }
      const { drive_id, location_id, tree_id, caption, latitude, longitude } = req.body || {};
      const ins = await db.execute(
        'INSERT INTO photos (drive_id, location_id, uploaded_by, file_url, caption, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [
          drive_id ? Number(drive_id) : null,
          location_id ? Number(location_id) : null,
          req.user!.id,
          fileUrl,
          caption || '',
          latitude ? Number(latitude) : null,
          longitude ? Number(longitude) : null,
        ]
      );
      if (tree_id) {
        const tId = Number(tree_id);
        await db.execute(
          'INSERT INTO Tree_Photos (tree_id, uploaded_by, photo_url, caption) VALUES (?, ?, ?, ?)',
          [tId, req.user!.id, fileUrl, caption || 'Field photograph upload']
        );
        await recalculateTreeCarbonOffset(tId, 'photo_uploaded', req.user!.id, {
          notes: `Photograph uploaded for tree #${tId}`,
        });
      }
      const created = await db.query('SELECT * FROM photos WHERE id = ?', [ins.insertId]);
      res.status(201).json({ photo: created.rows[0] });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Feedback
  app.get('/api/feedback', async (req, res) => {
    try {
      const driveId = req.query.drive_id ? Number(req.query.drive_id) : null;
      const sql = driveId
        ? `SELECT f.*, u.name AS user_name, d.title AS drive_title
           FROM feedback f JOIN users u ON f.user_id = u.id JOIN Plantation_Drives d ON f.drive_id = d.id
           WHERE f.drive_id = ? ORDER BY f.created_at DESC`
        : `SELECT f.*, u.name AS user_name, d.title AS drive_title
           FROM feedback f JOIN users u ON f.user_id = u.id JOIN Plantation_Drives d ON f.drive_id = d.id
           ORDER BY f.created_at DESC`;
      const result = await db.query(sql, driveId ? [driveId] : []);
      res.json({ feedback: result.rows });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/feedback', requireAuth, async (req, res) => {
    try {
      const { drive_id, rating, comment } = req.body || {};
      const cleanComment = String(comment || '').trim();
      const numRating = Math.min(5, Math.max(1, Number(rating || 5)));
      if (!drive_id || !cleanComment) {
        res.status(400).json({ error: 'Drive and feedback comment are required.' });
        return;
      }
      const ins = await db.execute(
        'INSERT INTO feedback (drive_id, user_id, rating, comment) VALUES (?, ?, ?, ?)',
        [Number(drive_id), req.user!.id, numRating, cleanComment]
      );
      const created = await db.query('SELECT * FROM feedback WHERE id = ?', [ins.insertId]);
      res.status(201).json({ feedback: created.rows[0] });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Reports & Exports
  app.get('/api/reports', async (req, res) => {
    try {
      const filters = {
        dateFrom: req.query.date_from ? String(req.query.date_from) : undefined,
        dateTo: req.query.date_to ? String(req.query.date_to) : undefined,
        driveId: req.query.drive_id ? Number(req.query.drive_id) : undefined,
        locationId: req.query.location_id ? Number(req.query.location_id) : undefined,
      };
      const payload = await buildReportPayload(filters);
      const saved = await db.query(
        `SELECT r.*, d.title AS drive_title, l.name AS location_name, u.name AS generated_by_name
         FROM reports r
         LEFT JOIN Plantation_Drives d ON r.drive_id = d.id
         LEFT JOIN locations l ON r.location_id = l.id
         LEFT JOIN users u ON r.generated_by = u.id
         ORDER BY r.created_at DESC`
      );
      res.json({ ...payload, savedReports: saved.rows });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/reports', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const { title, date_from, date_to, drive_id, location_id, format } = req.body || {};
      const payload = await buildReportPayload({
        title: title || 'GreenTrack 360 Plantation Report',
        dateFrom: date_from || undefined,
        dateTo: date_to || undefined,
        driveId: drive_id ? Number(drive_id) : undefined,
        locationId: location_id ? Number(location_id) : undefined,
      });
      const code = `RPT-${Date.now().toString().slice(-6)}`;
      const ins = await db.execute(
        `INSERT INTO reports (report_code, title, drive_id, location_id, generated_by, date_from, date_to, total_trees, survival_rate, co2_kg, format)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          code,
          payload.title,
          drive_id ? Number(drive_id) : null,
          location_id ? Number(location_id) : null,
          req.user!.id,
          date_from || null,
          date_to || null,
          payload.summary.totalTreesPlanted,
          Number(payload.summary.survivalRate.toFixed(2)),
          payload.summary.estimatedCo2Kg,
          format || 'combined',
        ]
      );
      const saved = await db.query('SELECT * FROM reports WHERE id = ?', [ins.insertId]);
      res.status(201).json({ report: saved.rows[0] });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/reports/:id/drive', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { drive_file_id, drive_folder_id, drive_web_link } = req.body || {};
      if (!drive_file_id || !drive_web_link) {
        res.status(400).json({ error: 'Drive file ID and link are required.' });
        return;
      }
      await db.execute('UPDATE reports SET drive_file_id = ?, drive_folder_id = ?, drive_web_link = ? WHERE id = ?', [
        drive_file_id,
        drive_folder_id || null,
        drive_web_link,
        id,
      ]);
      const updated = await db.query('SELECT * FROM reports WHERE id = ?', [id]);
      res.json({ report: updated.rows[0] });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/reports/export/pdf', async (req, res) => {
    try {
      const payload = await buildReportPayload({
        title: req.query.title ? String(req.query.title) : 'GreenTrack 360 Plantation Report',
        dateFrom: req.query.date_from ? String(req.query.date_from) : undefined,
        dateTo: req.query.date_to ? String(req.query.date_to) : undefined,
        driveId: req.query.drive_id ? Number(req.query.drive_id) : undefined,
        locationId: req.query.location_id ? Number(req.query.location_id) : undefined,
      });
      const buf = await generatePdfBuffer(payload);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="GreenTrack360_Report.pdf"');
      res.send(buf);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/reports/export/excel', async (req, res) => {
    try {
      const payload = await buildReportPayload({
        title: req.query.title ? String(req.query.title) : 'GreenTrack 360 Plantation Report',
        dateFrom: req.query.date_from ? String(req.query.date_from) : undefined,
        dateTo: req.query.date_to ? String(req.query.date_to) : undefined,
        driveId: req.query.drive_id ? Number(req.query.drive_id) : undefined,
        locationId: req.query.location_id ? Number(req.query.location_id) : undefined,
      });
      const buf = await generateExcelBuffer(payload);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="GreenTrack360_Report.xlsx"');
      res.send(buf);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/reports/export/csv', async (req, res) => {
    try {
      const reportType = String(req.query.report_type || 'all');
      const payload = await buildReportPayload({
        title: req.query.title ? String(req.query.title) : 'GreenTrack 360 Report',
        dateFrom: req.query.date_from ? String(req.query.date_from) : undefined,
        dateTo: req.query.date_to ? String(req.query.date_to) : undefined,
        driveId: req.query.drive_id ? Number(req.query.drive_id) : undefined,
        locationId: req.query.location_id ? Number(req.query.location_id) : undefined,
      });
      const esc = (v: unknown) => {
        const s = String(v ?? '').replace(/"/g, '""');
        return /[",\n\r]/.test(s) ? `"${s}"` : s;
      };
      const lines: string[] = [];
      if (reportType === 'drives') {
        lines.push(['Drive Title', 'Date', 'Status', 'Location', 'Target Trees', 'Monitored Trees', 'Volunteer Count', 'Volunteers'].map(esc).join(','));
        for (const d of payload.drives) {
          lines.push([d.title, d.drive_date, d.status, d.location_name, d.target_trees, d.trees_monitored, d.volunteer_count, d.volunteers || ''].map(esc).join(','));
        }
      } else if (reportType === 'volunteers') {
        const volRes = await db.query(
          `SELECT u.id, u.name, u.email, u.organization,
                  (SELECT COUNT(*) FROM Volunteer_Registrations vr WHERE vr.user_id = u.id AND vr.status = 'registered') AS drives_joined,
                  (SELECT COUNT(*) FROM Trees t WHERE t.volunteer_id = u.id) AS trees_planted,
                  (SELECT COUNT(*) FROM Tree_Monitoring_Records tmr WHERE tmr.volunteer_id = u.id) AS monitoring_updates
           FROM users u WHERE u.role = 'volunteer' ORDER BY trees_planted DESC, u.name ASC`
        );
        lines.push(['Volunteer Name', 'Email', 'Organization', 'Drives Joined', 'Trees Planted', 'Monitoring Updates'].map(esc).join(','));
        for (const v of volRes.rows) {
          lines.push([v.name, v.email, v.organization || '', v.drives_joined, v.trees_planted, v.monitoring_updates].map(esc).join(','));
        }
      } else if (reportType === 'survival') {
        const survRes = await db.query(
          `SELECT sr.monitoring_date, d.title AS drive_title, u.name AS volunteer_name,
                  sr.total_trees_planted, sr.total_trees_alive, sr.total_trees_dead, sr.total_trees_needing_attention, sr.unclassified_trees, sr.notes
           FROM Drive_Survival_Reports sr
           JOIN Plantation_Drives d ON sr.drive_id = d.id
           LEFT JOIN users u ON sr.volunteer_id = u.id
           ORDER BY sr.monitoring_date DESC, sr.id DESC`
        );
        lines.push(['Monitoring Date', 'Drive', 'Volunteer', 'Planted', 'Alive', 'Dead', 'Needs Attention', 'Unclassified', 'Notes'].map(esc).join(','));
        for (const r of survRes.rows) {
          lines.push([r.monitoring_date, r.drive_title, r.volunteer_name || '', r.total_trees_planted, r.total_trees_alive, r.total_trees_dead, r.total_trees_needing_attention, r.unclassified_trees, r.notes || ''].map(esc).join(','));
        }
      } else {
        lines.push(['Record Code', 'Species', 'Drive', 'Location', 'Date', 'Trees Planted', 'Healthy', 'Needs Attention', 'Dead', 'Growth Stage', 'Organization', 'Est CO2 (kg)'].map(esc).join(','));
        for (const r of payload.records) {
          lines.push([r.record_code, r.species, r.drive_title || '', r.location_name, r.planted_date, r.trees_planted, r.healthy_count, r.unhealthy_count, r.dead_count, r.growth_stage, r.organization, r.co2_kg].map(esc).join(','));
        }
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="GreenTrack360_${reportType}_Report.csv"`);
      res.send(lines.join('\r\n'));
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/notifications', requireAuth, async (req, res) => {
    try {
      const isAdminUser = req.user!.role === 'admin';
      const userId = req.user!.id;
      const items: Array<{
        id: string;
        category: 'drive' | 'monitoring' | 'survival' | 'carbon' | 'volunteer';
        title: string;
        message: string;
        timestamp: string;
        tab: string;
        severity: 'info' | 'success' | 'warning';
      }> = [];

      const drivesRes = await db.query(
        `SELECT id, drive_code, title, drive_date, location_name, status, created_at
         FROM Plantation_Drives
         ${isAdminUser ? '' : "WHERE status = 'published'"}
         ORDER BY id DESC LIMIT 8`
      );
      for (const d of drivesRes.rows) {
        items.push({
          id: `drive-${d.id}`,
          category: 'drive',
          title: `Plantation Drive: ${d.title}`,
          message: `${d.drive_code} at ${d.location_name} scheduled for ${d.drive_date} (${d.status}).`,
          timestamp: String(d.created_at || d.drive_date),
          tab: 'drives',
          severity: 'info',
        });
      }

      const monRes = await db.query(
        `SELECT tmr.id, tmr.monitoring_date, tmr.tree_condition, tmr.created_at,
                t.tree_uid, t.tree_name, d.title AS drive_title, u.name AS volunteer_name
         FROM Tree_Monitoring_Records tmr
         JOIN Trees t ON tmr.tree_id = t.id
         JOIN Plantation_Drives d ON t.drive_id = d.id
         LEFT JOIN users u ON tmr.volunteer_id = u.id
         ${isAdminUser ? '' : 'WHERE tmr.volunteer_id = ? OR t.drive_id IN (SELECT drive_id FROM Volunteer_Registrations WHERE user_id = ?)'}
         ORDER BY tmr.id DESC LIMIT 8`,
        isAdminUser ? [] : [userId, userId]
      );
      for (const m of monRes.rows) {
        items.push({
          id: `mon-${m.id}`,
          category: 'monitoring',
          title: `Tree Monitoring: ${m.tree_name} (${m.tree_uid})`,
          message: `${m.volunteer_name || 'Steward'} recorded status "${m.tree_condition}" in ${m.drive_title}.`,
          timestamp: String(m.created_at || m.monitoring_date),
          tab: 'monitoring',
          severity: m.tree_condition === 'Healthy' ? 'success' : 'warning',
        });
      }

      const survRes = await db.query(
        `SELECT sr.id, sr.monitoring_date, sr.total_trees_alive, sr.total_trees_planted, sr.created_at,
                d.title AS drive_title, u.name AS volunteer_name
         FROM Drive_Survival_Reports sr
         JOIN Plantation_Drives d ON sr.drive_id = d.id
         LEFT JOIN users u ON sr.volunteer_id = u.id
         ${isAdminUser ? '' : 'WHERE sr.volunteer_id = ? OR sr.drive_id IN (SELECT drive_id FROM Volunteer_Registrations WHERE user_id = ?)'}
         ORDER BY sr.id DESC LIMIT 6`,
        isAdminUser ? [] : [userId, userId]
      );
      for (const s of survRes.rows) {
        items.push({
          id: `surv-${s.id}`,
          category: 'survival',
          title: `Survival Update: ${s.drive_title}`,
          message: `${s.volunteer_name || 'Volunteer'} logged ${s.total_trees_alive}/${s.total_trees_planted} trees alive on ${s.monitoring_date}.`,
          timestamp: String(s.created_at || s.monitoring_date),
          tab: 'monitoring',
          severity: 'success',
        });
      }

      if (isAdminUser) {
        const regRes = await db.query(
          `SELECT vr.id, vr.registered_at, u.name AS volunteer_name, d.title AS drive_title
           FROM Volunteer_Registrations vr
           JOIN users u ON vr.user_id = u.id
           JOIN Plantation_Drives d ON vr.drive_id = d.id
           WHERE vr.status = 'registered'
           ORDER BY vr.id DESC LIMIT 6`
        );
        for (const r of regRes.rows) {
          items.push({
            id: `reg-${r.id}`,
            category: 'volunteer',
            title: `Volunteer Joined Drive`,
            message: `${r.volunteer_name} joined "${r.drive_title}".`,
            timestamp: String(r.registered_at),
            tab: 'volunteers',
            severity: 'info',
          });
        }
      }

      const histRes = await db.query(
        `SELECT id, trigger_event, alive_trees_count, estimated_annual_co2_kg, calculation_date
         FROM Carbon_Offset_History ORDER BY id DESC LIMIT 5`
      );
      for (const c of histRes.rows) {
        items.push({
          id: `carbon-${c.id}`,
          category: 'carbon',
          title: `Carbon Offset Recalculated`,
          message: `${c.alive_trees_count} verified living trees -> Est. ${Number(c.estimated_annual_co2_kg).toLocaleString()} kg CO2/year (${c.trigger_event}).`,
          timestamp: String(c.calculation_date),
          tab: 'carbon',
          severity: 'success',
        });
      }

      items.sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
      res.json({ notifications: items.slice(0, 25) });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // ============================
  // CARBON OFFSET & ASSUMPTIONS ENDPOINTS
  // ============================
  app.get('/api/carbon/summary', optionalAuth, async (req, res) => {
    try {
      const payload = await buildCarbonSummary(req.user || null);
      res.json(payload);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/carbon/rates', async (_req, res) => {
    try {
      const result = await db.query(
        `SELECT r.*, u.name AS updated_by_name
         FROM Carbon_Absorption_Rates r
         LEFT JOIN users u ON r.updated_by = u.id
         ORDER BY CASE WHEN r.species = 'Default' THEN 1 ELSE 0 END, r.species ASC,
                  CASE r.age_category WHEN 'Sapling' THEN 1 WHEN 'Young' THEN 2 ELSE 3 END`
      );
      res.json({
        rates: result.rows.map((r) => ({ ...r, annual_co2_kg: Number(r.annual_co2_kg) })),
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  const upsertCarbonRateHandler = async (req: express.Request, res: express.Response) => {
    try {
      const b = req.body || {};
      const species = String(b.species || '').trim();
      const ageCategory = String(b.age_category || 'Sapling').trim() as AgeCategory;
      const annualCo2Kg = Number(b.annual_co2_kg);
      const source = String(b.source || '').trim();
      const effectiveDate = String(b.effective_date || new Date().toISOString().slice(0, 10)).trim();
      const notes = String(b.notes || '').trim();

      if (!species || !['Sapling', 'Young', 'Mature'].includes(ageCategory)) {
        res.status(400).json({ error: 'Valid tree species and age category (Sapling, Young, or Mature) are required.' });
        return;
      }
      if (Number.isNaN(annualCo2Kg) || annualCo2Kg <= 0 || annualCo2Kg > 1000) {
        res.status(400).json({ error: 'Annual CO2 absorption rate must be between 0.1 and 1000 kg/tree/year.' });
        return;
      }
      if (!source || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
        res.status(400).json({ error: 'Scientific source and effective date (YYYY-MM-DD) are required.' });
        return;
      }

      const existing = await db.query(
        'SELECT id FROM Carbon_Absorption_Rates WHERE LOWER(species) = LOWER(?) AND age_category = ?',
        [species, ageCategory]
      );
      let rateId: number;
      if (existing.rows[0]) {
        rateId = Number(existing.rows[0].id);
        await db.execute(
          `UPDATE Carbon_Absorption_Rates
           SET species = ?, annual_co2_kg = ?, source = ?, effective_date = ?, notes = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [species, annualCo2Kg, source, effectiveDate, notes || null, req.user!.id, rateId]
        );
      } else {
        const ins = await db.execute(
          `INSERT INTO Carbon_Absorption_Rates (species, age_category, annual_co2_kg, source, effective_date, notes, updated_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [species, ageCategory, annualCo2Kg, source, effectiveDate, notes || null, req.user!.id]
        );
        rateId = Number(ins.insertId);
      }

      await recalculateAllCarbonOffsets(
        'rate_updated',
        req.user!.id,
        `Updated ${species} (${ageCategory}) rate to ${annualCo2Kg} kg CO2/yr (${source})`
      );

      const saved = await db.query('SELECT * FROM Carbon_Absorption_Rates WHERE id = ?', [rateId]);
      const summary = await buildCarbonSummary(req.user || null);
      res.json({ rate: saved.rows[0], summary });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  };

  app.post('/api/carbon/rates', requireAuth, requireRole('admin'), upsertCarbonRateHandler);
  app.put('/api/carbon/rates', requireAuth, requireRole('admin'), upsertCarbonRateHandler);
  app.put('/api/carbon/rates/:id', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const found = await db.query('SELECT * FROM Carbon_Absorption_Rates WHERE id = ?', [id]);
      const existing = found.rows[0];
      if (!existing) {
        res.status(404).json({ error: 'Carbon absorption rate not found.' });
        return;
      }
      const b = req.body || {};
      const annualCo2Kg = b.annual_co2_kg !== undefined ? Number(b.annual_co2_kg) : Number(existing.annual_co2_kg);
      const source = b.source !== undefined ? String(b.source).trim() : String(existing.source);
      const effectiveDate = b.effective_date !== undefined ? String(b.effective_date).trim() : String(existing.effective_date);
      const notes = b.notes !== undefined ? String(b.notes).trim() : existing.notes;

      if (Number.isNaN(annualCo2Kg) || annualCo2Kg <= 0 || annualCo2Kg > 1000 || !source) {
        res.status(400).json({ error: 'Valid positive CO2 rate and scientific source are required.' });
        return;
      }

      await db.execute(
        `UPDATE Carbon_Absorption_Rates
         SET annual_co2_kg = ?, source = ?, effective_date = ?, notes = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [annualCo2Kg, source, effectiveDate, notes || null, req.user!.id, id]
      );

      await recalculateAllCarbonOffsets(
        'rate_updated',
        req.user!.id,
        `Updated ${existing.species} (${existing.age_category}) rate to ${annualCo2Kg} kg CO2/yr`
      );
      const updated = await db.query('SELECT * FROM Carbon_Absorption_Rates WHERE id = ?', [id]);
      const summary = await buildCarbonSummary(req.user || null);
      res.json({ rate: updated.rows[0], summary });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  function requireAdminHeaderOrQuery(req: express.Request, res: express.Response, next: express.NextFunction) {
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ')
      ? header.slice(7)
      : req.query.token
      ? String(req.query.token)
      : '';
    if (!token) {
      res.status(401).json({ error: 'Admin authentication required.' });
      return;
    }
    try {
      const user = jwt.verify(token, JWT_SECRET) as AuthUser;
      if (user.role !== 'admin') {
        res.status(403).json({ error: 'Access denied. Admin role required.' });
        return;
      }
      req.user = user;
      next();
    } catch {
      res.status(401).json({ error: 'Invalid or expired session token.' });
    }
  }

  app.get('/api/carbon/reports/export/pdf', requireAdminHeaderOrQuery, async (req, res) => {
    try {
      const payload = await buildCarbonReportPayload(
        req.query.title ? String(req.query.title) : 'GreenTrack 360 Annual Carbon Offset Estimate Report'
      );
      const buf = await generateCarbonPdfBuffer(payload);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="GreenTrack360_Carbon_Offset_Report.pdf"');
      res.send(buf);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/carbon/reports/export/excel', requireAdminHeaderOrQuery, async (req, res) => {
    try {
      const payload = await buildCarbonReportPayload(
        req.query.title ? String(req.query.title) : 'GreenTrack 360 Annual Carbon Offset Estimate Report'
      );
      const buf = await generateCarbonExcelBuffer(payload);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="GreenTrack360_Carbon_Offset_Report.xlsx"');
      res.send(buf);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.get('/api/carbon/reports/export/csv', requireAdminHeaderOrQuery, async (_req, res) => {
    try {
      const payload = await buildCarbonReportPayload('GreenTrack 360 Carbon Offset Report');
      const esc = (v: unknown) => {
        const s = String(v ?? '').replace(/"/g, '""');
        return /[",\n\r]/.test(s) ? `"${s}"` : s;
      };
      const lines = [
        ['Section', 'Name / Species', 'Category / Code', 'Trees Planted', 'Verified Alive', 'Est. Annual CO2 (kg)', 'Est. Annual CO2 (tonnes)', 'Source / Notes'].map(esc).join(','),
        ['Summary', 'Verified Living Trees Total', 'All Drives', payload.summary.totalTreesPlanted, payload.summary.aliveTrees, payload.summary.estimatedAnnualCo2Kg, payload.summary.estimatedAnnualCo2Tonnes, payload.disclaimer].map(esc).join(','),
        ...payload.byDrive.map((d: any) =>
          ['By Drive', d.drive_title, d.drive_code, d.total_planted, d.alive_trees, d.estimated_annual_co2_kg, d.estimated_annual_co2_tonnes, d.location_name].map(esc).join(',')
        ),
        ...payload.bySpecies.map((s: any) =>
          ['By Species', s.species, s.age_category, s.total_planted, s.alive_trees, s.estimated_annual_co2_kg, s.estimated_annual_co2_tonnes, s.source].map(esc).join(',')
        ),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="GreenTrack360_Carbon_Offset_Report.csv"');
      res.send(lines.join('\r\n'));
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Download updated full-stack ZIP
  app.get('/api/download-zip', (_req, res) => {
    const zipPath = path.resolve(
      process.cwd(),
      'public',
      'GreenTrack360_Remove_Personal_Carbon_Offset.zip'
    );
    if (!fs.existsSync(zipPath)) {
      res.status(404).json({ error: 'Project ZIP package not yet built.' });
      return;
    }
    res.download(zipPath, 'GreenTrack360_Remove_Personal_Carbon_Offset.zip');
  });

  // Never let unmatched /api/* routes fall through to Vite/SPA index.html (200 OK)
  app.use('/api', (req, res) => {
    res.status(404).json({
      success: false,
      error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
    });
  });

  // Always return JSON for upload/validation errors on /api/*
  app.use('/api', (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = err?.code === 'LIMIT_FILE_SIZE' ? 400 : err?.status || 400;
    const message =
      err?.code === 'LIMIT_FILE_SIZE'
        ? 'Uploaded image exceeds the 5 MB size limit.'
        : err?.message || 'Request validation failed.';
    res.status(status).json({ error: message });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GreenTrack 360 full-stack server listening on http://0.0.0.0:${PORT} (DB: ${db.clientType})`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
