import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';

export const SPECIES_RATES: Record<string, { rateKg: number; scientific: string }> = {
  Neem: { rateKg: 22, scientific: 'Azadirachta indica' },
  Banyan: { rateKg: 30, scientific: 'Ficus benghalensis' },
  Teak: { rateKg: 25, scientific: 'Tectona grandis' },
  Mango: { rateKg: 20, scientific: 'Mangifera indica' },
  Bamboo: { rateKg: 35, scientific: 'Bambusoideae' },
  Arjun: { rateKg: 24, scientific: 'Terminalia arjuna' },
  Pongamia: { rateKg: 21, scientific: 'Pongamia pinnata' },
};

export function estimateCarbonKg(record: {
  species: string;
  healthy_count: number;
  unhealthy_count: number;
  planted_date: string;
}): number {
  const rate = SPECIES_RATES[record.species]?.rateKg ?? 20;
  const refDate = new Date();
  const planted = new Date(record.planted_date);
  const years = Math.max(0.25, (refDate.getTime() - planted.getTime()) / (365.25 * 24 * 3600 * 1000));
  return Math.round((Number(record.healthy_count) + Number(record.unhealthy_count) * 0.5) * rate * years);
}

export interface ReportPayload {
  title: string;
  generatedAt: string;
  filters: {
    dateFrom?: string;
    dateTo?: string;
    driveTitle?: string;
    locationName?: string;
  };
  summary: {
    totalRecords: number;
    totalTreesPlanted: number;
    totalHealthy: number;
    totalUnhealthy: number;
    totalDead: number;
    survivalRate: number;
    estimatedCo2Kg: number;
  };
  records: Array<{
    record_code: string;
    species: string;
    location_name: string;
    address: string;
    latitude: number;
    longitude: number;
    planted_date: string;
    trees_planted: number;
    healthy_count: number;
    unhealthy_count: number;
    dead_count: number;
    growth_stage: string;
    organization: string;
    drive_title?: string;
    co2_kg: number;
  }>;
  drives: Array<{
    id: number;
    title: string;
    drive_date: string;
    status: string;
    location_name: string;
    target_trees: number;
    trees_monitored: number;
    volunteer_count: number;
    volunteers?: string;
  }>;
}

export async function generatePdfBuffer(data: ReportPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 44, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.rect(0, 0, doc.page.width, 86).fill('#14532d');
    doc.fillColor('#ffffff').fontSize(20).font('Helvetica-Bold').text('GreenTrack 360', 44, 24);
    doc.fontSize(10).font('Helvetica').text('Smart Tree Plantation, Drive Monitoring & Carbon Offset Report', 44, 50);
    doc.fontSize(9).text(`Generated: ${new Date(data.generatedAt).toLocaleString()}`, 44, 64);

    doc.fillColor('#12271a').fontSize(15).font('Helvetica-Bold').text(data.title, 44, 104);

    const filterBits: string[] = [];
    if (data.filters.dateFrom || data.filters.dateTo) {
      filterBits.push(`Date Range: ${data.filters.dateFrom || 'Start'} to ${data.filters.dateTo || 'Present'}`);
    }
    if (data.filters.driveTitle) filterBits.push(`Drive: ${data.filters.driveTitle}`);
    if (data.filters.locationName) filterBits.push(`Location: ${data.filters.locationName}`);
    if (filterBits.length > 0) {
      doc.fillColor('#5b7064').fontSize(9).font('Helvetica').text(filterBits.join('  |  '), 44, 124);
    }

    const startY = filterBits.length > 0 ? 144 : 132;
    doc.roundedRect(44, startY, doc.page.width - 88, 62, 6).fillAndStroke('#f6fbf7', '#d6e6db');

    const kpis = [
      { label: 'Trees Planted', value: data.summary.totalTreesPlanted.toLocaleString() },
      { label: 'Survival Rate', value: `${data.summary.survivalRate.toFixed(1)}%` },
      { label: 'Est. CO2 Offset', value: `${(data.summary.estimatedCo2Kg / 1000).toFixed(2)} t` },
      { label: 'Healthy Trees', value: data.summary.totalHealthy.toLocaleString() },
    ];
    const colW = (doc.page.width - 88) / 4;
    kpis.forEach((k, i) => {
      const x = 56 + i * colW;
      doc.fillColor('#15803d').fontSize(14).font('Helvetica-Bold').text(k.value, x, startY + 14);
      doc.fillColor('#5b7064').fontSize(8.5).font('Helvetica').text(k.label, x, startY + 36);
    });

    let y = startY + 84;
    doc.fillColor('#14532d').fontSize(12).font('Helvetica-Bold').text('Plantation Records', 44, y);
    y += 18;

    const headers = ['Code', 'Species', 'Location', 'Date', 'Planted', 'Survival', 'Est. CO2'];
    const cols = [44, 96, 152, 290, 355, 412, 468];

    doc.rect(44, y, doc.page.width - 88, 20).fill('#dcfce7');
    doc.fillColor('#14532d').fontSize(8.5).font('Helvetica-Bold');
    headers.forEach((h, i) => doc.text(h, cols[i] + 4, y + 6, { width: 130 }));
    y += 22;

    doc.font('Helvetica').fontSize(8.5);
    for (const r of data.records) {
      if (y > doc.page.height - 80) {
        doc.addPage();
        y = 48;
      }
      const surv = r.trees_planted > 0 ? (((r.healthy_count + r.unhealthy_count) / r.trees_planted) * 100).toFixed(0) : '0';
      doc.fillColor('#12271a');
      doc.text(r.record_code, cols[0] + 4, y, { width: 50 });
      doc.text(r.species, cols[1] + 4, y, { width: 54 });
      doc.text(r.location_name, cols[2] + 4, y, { width: 132 });
      doc.text(r.planted_date, cols[3] + 4, y, { width: 62 });
      doc.text(r.trees_planted.toLocaleString(), cols[4] + 4, y, { width: 52 });
      doc.text(`${surv}%`, cols[5] + 4, y, { width: 50 });
      doc.text(`${r.co2_kg.toLocaleString()} kg`, cols[6] + 4, y, { width: 80 });
      y += 16;
      doc.fillColor('#5b7064').fontSize(7.5).text(
        `GPS: ${Number(r.latitude).toFixed(4)}, ${Number(r.longitude).toFixed(4)} | Org: ${r.organization}`,
        cols[0] + 4,
        y,
        { width: doc.page.width - 96 }
      );
      y += 14;
      doc.moveTo(44, y).lineTo(doc.page.width - 44, y).strokeColor('#e5efe8').lineWidth(0.5).stroke();
      y += 6;
      doc.fontSize(8.5);
    }

    if (data.drives.length > 0) {
      if (y > doc.page.height - 120) {
        doc.addPage();
        y = 48;
      } else {
        y += 12;
      }
      doc.fillColor('#14532d').fontSize(12).font('Helvetica-Bold').text('Plantation Drives & Volunteers', 44, y);
      y += 20;

      for (const drv of data.drives) {
        if (y > doc.page.height - 70) {
          doc.addPage();
          y = 48;
        }
        doc.fillColor('#12271a').fontSize(9.5).font('Helvetica-Bold').text(`${drv.title} (${drv.drive_date}) - ${drv.status.toUpperCase()}`, 44, y);
        y += 13;
        doc.fillColor('#5b7064').fontSize(8.5).font('Helvetica').text(
          `Location: ${drv.location_name} | Target: ${drv.target_trees} | Monitored Trees: ${drv.trees_monitored} | Volunteers: ${drv.volunteer_count}${drv.volunteers ? ` (${drv.volunteers})` : ''}`,
          44,
          y,
          { width: doc.page.width - 88 }
        );
        y += 18;
      }
    }

    doc.fillColor('#5b7064').fontSize(8).text(
      'Note: Carbon figures are species-rate estimates based on surviving trees, not verified carbon credits.',
      44,
      doc.page.height - 36,
      { align: 'center', width: doc.page.width - 88 }
    );

    doc.end();
  });
}

export async function generateExcelBuffer(data: ReportPayload): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'GreenTrack 360';
  wb.created = new Date();

  const summarySheet = wb.addWorksheet('Summary');
  summarySheet.columns = [
    { header: 'Metric', key: 'metric', width: 32 },
    { header: 'Value', key: 'value', width: 28 },
  ];
  summarySheet.addRows([
    { metric: 'Report Title', value: data.title },
    { metric: 'Generated At', value: data.generatedAt },
    { metric: 'Date From', value: data.filters.dateFrom || 'All' },
    { metric: 'Date To', value: data.filters.dateTo || 'All' },
    { metric: 'Drive Filter', value: data.filters.driveTitle || 'All Drives' },
    { metric: 'Location Filter', value: data.filters.locationName || 'All Locations' },
    { metric: 'Total Plantation Records', value: data.summary.totalRecords },
    { metric: 'Total Trees Planted', value: data.summary.totalTreesPlanted },
    { metric: 'Healthy Trees', value: data.summary.totalHealthy },
    { metric: 'Unhealthy Trees', value: data.summary.totalUnhealthy },
    { metric: 'Dead Trees', value: data.summary.totalDead },
    { metric: 'Overall Survival Rate (%)', value: Number(data.summary.survivalRate.toFixed(2)) },
    { metric: 'Estimated CO2 Absorbed (kg)', value: Math.round(data.summary.estimatedCo2Kg) },
  ]);
  summarySheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  summarySheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };

  const recSheet = wb.addWorksheet('Plantation Records');
  recSheet.columns = [
    { header: 'Record Code', key: 'record_code', width: 14 },
    { header: 'Species', key: 'species', width: 14 },
    { header: 'Location', key: 'location_name', width: 28 },
    { header: 'Address', key: 'address', width: 34 },
    { header: 'Latitude', key: 'latitude', width: 12 },
    { header: 'Longitude', key: 'longitude', width: 12 },
    { header: 'Planted Date', key: 'planted_date', width: 14 },
    { header: 'Trees Planted', key: 'trees_planted', width: 14 },
    { header: 'Healthy', key: 'healthy_count', width: 12 },
    { header: 'Unhealthy', key: 'unhealthy_count', width: 12 },
    { header: 'Dead', key: 'dead_count', width: 10 },
    { header: 'Growth Stage', key: 'growth_stage', width: 14 },
    { header: 'Organization', key: 'organization', width: 24 },
    { header: 'Drive', key: 'drive_title', width: 28 },
    { header: 'Est. CO2 (kg)', key: 'co2_kg', width: 16 },
  ];
  recSheet.addRows(data.records);
  recSheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  recSheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF15803D' } };

  const drvSheet = wb.addWorksheet('Drives & Volunteers');
  drvSheet.columns = [
    { header: 'Drive ID', key: 'id', width: 10 },
    { header: 'Drive Title', key: 'title', width: 32 },
    { header: 'Date', key: 'drive_date', width: 14 },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'Location', key: 'location_name', width: 28 },
    { header: 'Target Trees', key: 'target_trees', width: 14 },
    { header: 'Monitored Trees', key: 'trees_monitored', width: 16 },
    { header: 'Volunteer Count', key: 'volunteer_count', width: 16 },
    { header: 'Registered Volunteers', key: 'volunteers', width: 42 },
  ];
  drvSheet.addRows(data.drives);
  drvSheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  drvSheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export interface CarbonReportPayload {
  title: string;
  generatedAt: string;
  disclaimer: string;
  summary: {
    totalTreesPlanted: number;
    aliveTrees: number;
    needsAttentionTrees: number;
    notSurvivingTrees: number;
    unverifiedTrees: number;
    estimatedAnnualCo2Kg: number;
    estimatedAnnualCo2Tonnes: number;
  };
  byDrive: Array<{
    drive_id: number;
    drive_code: string;
    drive_title: string;
    location_name: string;
    drive_date: string;
    total_planted: number;
    alive_trees: number;
    needs_attention_trees: number;
    not_surviving_trees: number;
    unverified_trees: number;
    estimated_annual_co2_kg: number;
    estimated_annual_co2_tonnes: number;
  }>;
  bySpecies: Array<{
    species: string;
    age_category: string;
    total_planted: number;
    alive_trees: number;
    annual_co2_kg_rate: number;
    estimated_annual_co2_kg: number;
    estimated_annual_co2_tonnes: number;
    source: string;
  }>;
  assumptions: Array<{
    species: string;
    age_category: string;
    annual_co2_kg: number;
    source: string;
    effective_date: string;
    notes?: string | null;
  }>;
  history: Array<{
    trigger_event: string;
    total_trees_planted: number;
    alive_trees_count: number;
    estimated_annual_co2_kg: number;
    estimated_annual_co2_tonnes: number;
    calculation_date: string;
    notes?: string | null;
  }>;
}

export async function generateCarbonPdfBuffer(data: CarbonReportPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 42, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.rect(0, 0, doc.page.width, 86).fill('#14532d');
    doc.fillColor('#ffffff').fontSize(20).font('Helvetica-Bold').text('GreenTrack 360', 42, 22);
    doc.fontSize(10).font('Helvetica').text('Verified Living Trees - Annual Carbon Offset Estimate Report', 42, 48);
    doc.fontSize(9).text(`Report Generated: ${new Date(data.generatedAt).toLocaleString()}`, 42, 64);

    doc.fillColor('#12271a').fontSize(14).font('Helvetica-Bold').text(data.title, 42, 102);

    doc.roundedRect(42, 124, doc.page.width - 84, 34, 4).fillAndStroke('#fffbeb', '#fcd34d');
    doc.fillColor('#78350f').fontSize(8).font('Helvetica').text(data.disclaimer, 50, 132, {
      width: doc.page.width - 100,
    });

    const kpiY = 168;
    doc.roundedRect(42, kpiY, doc.page.width - 84, 58, 6).fillAndStroke('#f6fbf7', '#d6e6db');
    const kpis = [
      { label: 'Trees Planted', value: data.summary.totalTreesPlanted.toLocaleString() },
      { label: 'Verified Alive', value: data.summary.aliveTrees.toLocaleString() },
      { label: 'Est. Annual CO2 (kg)', value: `${data.summary.estimatedAnnualCo2Kg.toLocaleString()} kg` },
      { label: 'Est. Annual CO2 (t)', value: `${data.summary.estimatedAnnualCo2Tonnes.toFixed(3)} t` },
    ];
    const colW = (doc.page.width - 84) / 4;
    kpis.forEach((k, i) => {
      const x = 52 + i * colW;
      doc.fillColor('#15803d').fontSize(13).font('Helvetica-Bold').text(k.value, x, kpiY + 12);
      doc.fillColor('#5b7064').fontSize(8).font('Helvetica').text(k.label, x, kpiY + 34);
    });

    let y = kpiY + 74;
    doc.fillColor('#14532d').fontSize(11).font('Helvetica-Bold').text('Carbon Offset by Plantation Drive', 42, y);
    y += 16;

    doc.rect(42, y, doc.page.width - 84, 18).fill('#dcfce7');
    doc.fillColor('#14532d').fontSize(8).font('Helvetica-Bold');
    doc.text('Drive', 46, y + 5, { width: 150 });
    doc.text('Location', 200, y + 5, { width: 110 });
    doc.text('Planted', 316, y + 5, { width: 48, align: 'right' });
    doc.text('Alive', 368, y + 5, { width: 42, align: 'right' });
    doc.text('Est. CO2/yr', 416, y + 5, { width: 70, align: 'right' });
    doc.text('Tonnes/yr', 490, y + 5, { width: 58, align: 'right' });
    y += 20;

    doc.font('Helvetica').fontSize(8);
    for (const d of data.byDrive) {
      if (y > doc.page.height - 90) {
        doc.addPage();
        y = 48;
      }
      doc.fillColor('#12271a');
      doc.text(`${d.drive_title} (${d.drive_code})`, 46, y, { width: 150 });
      doc.text(d.location_name, 200, y, { width: 110 });
      doc.text(String(d.total_planted), 316, y, { width: 48, align: 'right' });
      doc.text(String(d.alive_trees), 368, y, { width: 42, align: 'right' });
      doc.text(`${Number(d.estimated_annual_co2_kg).toFixed(1)} kg`, 416, y, { width: 70, align: 'right' });
      doc.text(`${Number(d.estimated_annual_co2_tonnes).toFixed(3)} t`, 490, y, { width: 58, align: 'right' });
      y += 22;
      doc.moveTo(42, y - 4).lineTo(doc.page.width - 42, y - 4).strokeColor('#e5efe8').lineWidth(0.5).stroke();
    }

    y += 10;
    if (y > doc.page.height - 130) {
      doc.addPage();
      y = 48;
    }
    doc.fillColor('#14532d').fontSize(11).font('Helvetica-Bold').text('Carbon Offset by Tree Species & Age Category', 42, y);
    y += 16;

    doc.rect(42, y, doc.page.width - 84, 18).fill('#dcfce7');
    doc.fillColor('#14532d').fontSize(8).font('Helvetica-Bold');
    doc.text('Species', 46, y + 5, { width: 100 });
    doc.text('Age', 150, y + 5, { width: 60 });
    doc.text('Planted', 214, y + 5, { width: 50, align: 'right' });
    doc.text('Alive', 268, y + 5, { width: 46, align: 'right' });
    doc.text('Rate (kg/yr)', 318, y + 5, { width: 68, align: 'right' });
    doc.text('Est. CO2/yr', 392, y + 5, { width: 80, align: 'right' });
    doc.text('Tonnes/yr', 476, y + 5, { width: 70, align: 'right' });
    y += 20;

    doc.font('Helvetica').fontSize(8);
    for (const s of data.bySpecies) {
      if (y > doc.page.height - 90) {
        doc.addPage();
        y = 48;
      }
      doc.fillColor('#12271a');
      doc.text(s.species, 46, y, { width: 100 });
      doc.text(s.age_category, 150, y, { width: 60 });
      doc.text(String(s.total_planted), 214, y, { width: 50, align: 'right' });
      doc.text(String(s.alive_trees), 268, y, { width: 46, align: 'right' });
      doc.text(`${Number(s.annual_co2_kg_rate).toFixed(1)}`, 318, y, { width: 68, align: 'right' });
      doc.text(`${Number(s.estimated_annual_co2_kg).toFixed(1)} kg`, 392, y, { width: 80, align: 'right' });
      doc.text(`${Number(s.estimated_annual_co2_tonnes).toFixed(3)} t`, 476, y, { width: 70, align: 'right' });
      y += 16;
    }

    y += 12;
    if (y > doc.page.height - 130) {
      doc.addPage();
      y = 48;
    }
    doc.fillColor('#14532d').fontSize(11).font('Helvetica-Bold').text('Configured Absorption Assumptions & Sources', 42, y);
    y += 16;
    doc.font('Helvetica').fontSize(7.5);
    for (const a of data.assumptions) {
      if (y > doc.page.height - 70) {
        doc.addPage();
        y = 48;
      }
      doc.fillColor('#12271a').text(
        `${a.species} (${a.age_category}): ${Number(a.annual_co2_kg).toFixed(2)} kg CO2/tree/yr — Source: ${a.source} (Effective: ${a.effective_date})`,
        42,
        y,
        { width: doc.page.width - 84 }
      );
      y += 14;
    }

    doc.end();
  });
}

export async function generateCarbonExcelBuffer(data: CarbonReportPayload): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'GreenTrack 360';
  wb.created = new Date();

  const sumSheet = wb.addWorksheet('Carbon Summary');
  sumSheet.columns = [
    { header: 'Metric', key: 'metric', width: 38 },
    { header: 'Value', key: 'value', width: 46 },
  ];
  sumSheet.addRows([
    { metric: 'Report Title', value: data.title },
    { metric: 'Generated At', value: data.generatedAt },
    { metric: 'Estimate Disclaimer', value: data.disclaimer },
    { metric: 'Total Trees Planted (Unique Tagged Trees)', value: data.summary.totalTreesPlanted },
    { metric: 'Verified Alive (Healthy)', value: data.summary.aliveTrees },
    { metric: 'Trees Needing Attention (Excluded from CO2)', value: data.summary.needsAttentionTrees },
    { metric: 'Trees Not Surviving (Excluded from CO2)', value: data.summary.notSurvivingTrees },
    { metric: 'Unverified Trees (Excluded from CO2)', value: data.summary.unverifiedTrees },
    { metric: 'Estimated Annual CO2 Offset (kg)', value: Number(data.summary.estimatedAnnualCo2Kg.toFixed(2)) },
    { metric: 'Estimated Annual CO2 Offset (tonnes)', value: Number(data.summary.estimatedAnnualCo2Tonnes.toFixed(4)) },
  ]);
  sumSheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sumSheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };

  const drvSheet = wb.addWorksheet('By Plantation Drive');
  drvSheet.columns = [
    { header: 'Drive Code', key: 'drive_code', width: 16 },
    { header: 'Drive Title', key: 'drive_title', width: 34 },
    { header: 'Location', key: 'location_name', width: 28 },
    { header: 'Drive Date', key: 'drive_date', width: 14 },
    { header: 'Total Planted', key: 'total_planted', width: 14 },
    { header: 'Verified Alive', key: 'alive_trees', width: 14 },
    { header: 'Needs Attention', key: 'needs_attention_trees', width: 16 },
    { header: 'Not Surviving', key: 'not_surviving_trees', width: 14 },
    { header: 'Est. Annual CO2 (kg)', key: 'estimated_annual_co2_kg', width: 20 },
    { header: 'Est. Annual CO2 (tonnes)', key: 'estimated_annual_co2_tonnes', width: 22 },
  ];
  drvSheet.addRows(data.byDrive);
  drvSheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  drvSheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF15803D' } };

  const spSheet = wb.addWorksheet('By Species & Age');
  spSheet.columns = [
    { header: 'Species', key: 'species', width: 18 },
    { header: 'Age Category', key: 'age_category', width: 14 },
    { header: 'Total Planted', key: 'total_planted', width: 14 },
    { header: 'Verified Alive', key: 'alive_trees', width: 14 },
    { header: 'Rate (kg CO2/yr)', key: 'annual_co2_kg_rate', width: 18 },
    { header: 'Est. Annual CO2 (kg)', key: 'estimated_annual_co2_kg', width: 20 },
    { header: 'Est. Annual CO2 (tonnes)', key: 'estimated_annual_co2_tonnes', width: 22 },
    { header: 'Scientific Source', key: 'source', width: 48 },
  ];
  spSheet.addRows(data.bySpecies);
  spSheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  spSheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };

  const rateSheet = wb.addWorksheet('Assumptions & Sources');
  rateSheet.columns = [
    { header: 'Species', key: 'species', width: 18 },
    { header: 'Age Category', key: 'age_category', width: 14 },
    { header: 'Annual CO2 (kg/tree/yr)', key: 'annual_co2_kg', width: 22 },
    { header: 'Effective Date', key: 'effective_date', width: 16 },
    { header: 'Scientific Source', key: 'source', width: 52 },
    { header: 'Notes', key: 'notes', width: 38 },
  ];
  rateSheet.addRows(data.assumptions);
  rateSheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  rateSheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF15803D' } };

  const histSheet = wb.addWorksheet('Calculation History');
  histSheet.columns = [
    { header: 'Calculation Date', key: 'calculation_date', width: 22 },
    { header: 'Trigger Event', key: 'trigger_event', width: 20 },
    { header: 'Total Planted', key: 'total_trees_planted', width: 14 },
    { header: 'Verified Alive', key: 'alive_trees_count', width: 14 },
    { header: 'Est. Annual CO2 (kg)', key: 'estimated_annual_co2_kg', width: 20 },
    { header: 'Est. Annual CO2 (tonnes)', key: 'estimated_annual_co2_tonnes', width: 22 },
    { header: 'Notes', key: 'notes', width: 42 },
  ];
  histSheet.addRows(data.history);
  histSheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  histSheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } };

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
