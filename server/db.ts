import Database from 'better-sqlite3';
import mysql from 'mysql2/promise';
import path from 'path';
import fs from 'fs';

export type DbClientType = 'mysql' | 'sqlite';

export interface QueryResult {
  rows: any[];
  insertId?: number;
  affectedRows?: number;
}

export interface DbRunner {
  query(sql: string, params?: any[]): Promise<QueryResult>;
  execute(sql: string, params?: any[]): Promise<QueryResult>;
}

class UnifiedDatabase implements DbRunner {
  public clientType: DbClientType = 'sqlite';
  private sqlite: Database.Database | null = null;
  private mysqlPool: mysql.Pool | null = null;
  private sqliteTxQueue: Promise<void> = Promise.resolve();

  async init(): Promise<void> {
    const useMysql = Boolean(process.env.MYSQL_HOST && process.env.MYSQL_USER && process.env.DB_CLIENT !== 'sqlite');
    if (useMysql) {
      try {
        this.mysqlPool = mysql.createPool({
          host: process.env.MYSQL_HOST,
          port: Number(process.env.MYSQL_PORT || 3306),
          user: process.env.MYSQL_USER,
          password: process.env.MYSQL_PASSWORD || '',
          database: process.env.MYSQL_DATABASE || 'greentrack360',
          waitForConnections: true,
          connectionLimit: 10,
          multipleStatements: true,
        });
        await this.mysqlPool.query('SELECT 1');
        this.clientType = 'mysql';
        await this.initMysqlSchema();
        return;
      } catch (err) {
        console.warn('MySQL connection unavailable, using embedded SQLite engine:', (err as Error).message);
        this.mysqlPool = null;
      }
    }

    const dataDir = path.resolve(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const dbPath = path.join(dataDir, 'greentrack360.db');
    this.sqlite = new Database(dbPath);
    this.sqlite.pragma('journal_mode = WAL');
    this.sqlite.pragma('foreign_keys = ON');
    this.clientType = 'sqlite';
    this.initSqliteSchema();
  }

  private async initMysqlSchema(): Promise<void> {
    if (!this.mysqlPool) return;
    const schemaPath = path.resolve(process.cwd(), 'database/mysql_schema.sql');
    if (fs.existsSync(schemaPath)) {
      const sql = fs
        .readFileSync(schemaPath, 'utf8')
        .replace(/CREATE DATABASE[\s\S]*?USE\s+\w+;/i, '');
      await this.mysqlPool.query(sql);
    }
    await this.ensureMysqlColumns();
  }

  private async ensureMysqlColumns(): Promise<void> {
    if (!this.mysqlPool) return;
    const dbName = process.env.MYSQL_DATABASE || 'greentrack360';
    const addColIfMissing = async (table: string, col: string, ddl: string) => {
      const [rows] = (await this.mysqlPool!.query(
        `SELECT COUNT(*) AS c FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
        [dbName, table, col]
      )) as any;
      if (Number(rows?.[0]?.c || 0) === 0) {
        await this.mysqlPool!.query(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
      }
    };
    await addColIfMissing('Trees', 'initial_condition', "initial_condition ENUM('Healthy', 'Needs Attention', 'Not Surviving') NOT NULL DEFAULT 'Healthy'");
    await addColIfMissing('Trees', 'age_category', "age_category ENUM('Sapling', 'Young', 'Mature') NOT NULL DEFAULT 'Sapling'");
    await addColIfMissing('Trees', 'plantation_spot', 'plantation_spot VARCHAR(180) DEFAULT NULL');
    await addColIfMissing('Trees', 'photo_url', 'photo_url VARCHAR(500) DEFAULT NULL');
    await addColIfMissing('Trees', 'qr_code_url', 'qr_code_url VARCHAR(500) DEFAULT NULL');
    await addColIfMissing('Trees', 'public_passport_url', 'public_passport_url VARCHAR(500) DEFAULT NULL');
    await addColIfMissing('Trees', 'maintenance_notes', 'maintenance_notes TEXT');
    await addColIfMissing('Tree_Monitoring_Records', 'photograph_url', 'photograph_url VARCHAR(500) DEFAULT NULL');
    await addColIfMissing('Tree_Monitoring_Records', 'observations', 'observations TEXT');
    await addColIfMissing('Tree_Monitoring_Records', 'maintenance_notes', 'maintenance_notes TEXT');

    await this.mysqlPool.query(
      `UPDATE Trees
       SET plantation_spot = COALESCE(NULLIF(plantation_spot, ''), location_name),
           qr_code_url = COALESCE(NULLIF(qr_code_url, ''), CONCAT('/uploads/qr/', tree_uid, '.png')),
           public_passport_url = COALESCE(NULLIF(public_passport_url, ''), CONCAT('/?tree=', tree_uid))
       WHERE plantation_spot IS NULL OR qr_code_url IS NULL OR public_passport_url IS NULL`
    );
  }

  private initSqliteSchema(): void {
    if (!this.sqlite) return;

    // Migrate old DB cleanly if older schema existed without Plantation_Drives
    const hasDrivesTable = this.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='Plantation_Drives'")
      .get();
    const oldUsersTable = this.sqlite
      .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'")
      .get() as { sql?: string } | undefined;

    if (oldUsersTable?.sql?.includes("'coordinator'") && !hasDrivesTable) {
      // Rebuild cleanly to enforce strict Admin & Volunteer schema without Coordinator
      this.sqlite.exec(`
        PRAGMA foreign_keys = OFF;
        DROP TABLE IF EXISTS reports;
        DROP TABLE IF EXISTS feedback;
        DROP TABLE IF EXISTS photos;
        DROP TABLE IF EXISTS plantation_records;
        DROP TABLE IF EXISTS event_registrations;
        DROP TABLE IF EXISTS events;
        DROP TABLE IF EXISTS locations;
        DROP TABLE IF EXISTS users;
        DROP TABLE IF EXISTS roles;
        PRAGMA foreign_keys = ON;
      `);
    }

    this.sqlite.exec(`
      CREATE TABLE IF NOT EXISTS roles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE CHECK(name IN ('admin', 'volunteer')),
        description TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'volunteer' CHECK(role IN ('admin', 'volunteer')),
        phone TEXT,
        organization TEXT,
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended')),
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS locations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        address TEXT NOT NULL,
        city TEXT NOT NULL,
        state TEXT NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        area_hectares REAL DEFAULT 1.0,
        soil_type TEXT DEFAULT 'Loamy',
        added_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS Plantation_Drives (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        drive_code TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        description TEXT,
        drive_date TEXT NOT NULL,
        drive_time TEXT NOT NULL DEFAULT '08:00',
        location_id INTEGER REFERENCES locations(id) ON DELETE SET NULL,
        location_name TEXT NOT NULL,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        target_trees INTEGER NOT NULL DEFAULT 100,
        species TEXT NOT NULL DEFAULT 'Neem',
        volunteer_capacity INTEGER NOT NULL DEFAULT 50,
        instructions TEXT,
        image_url TEXT,
        status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'published', 'cancelled', 'completed')),
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS Volunteer_Registrations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        drive_id INTEGER NOT NULL REFERENCES Plantation_Drives(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'registered' CHECK(status IN ('registered', 'cancelled')),
        registered_at TEXT DEFAULT (datetime('now')),
        UNIQUE(drive_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS Trees (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tree_uid TEXT NOT NULL UNIQUE,
        drive_id INTEGER NOT NULL REFERENCES Plantation_Drives(id) ON DELETE CASCADE,
        volunteer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        tree_name TEXT NOT NULL,
        species TEXT NOT NULL,
        scientific_name TEXT,
        planting_date TEXT NOT NULL,
        location_name TEXT NOT NULL,
        plantation_spot TEXT,
        latitude REAL NOT NULL,
        longitude REAL NOT NULL,
        initial_condition TEXT NOT NULL DEFAULT 'Healthy' CHECK(initial_condition IN ('Healthy', 'Needs Attention', 'Not Surviving')),
        current_condition TEXT NOT NULL DEFAULT 'Healthy' CHECK(current_condition IN ('Healthy', 'Needs Attention', 'Not Surviving')),
        age_category TEXT NOT NULL DEFAULT 'Sapling' CHECK(age_category IN ('Sapling', 'Young', 'Mature')),
        photo_url TEXT,
        qr_code_url TEXT,
        public_passport_url TEXT,
        maintenance_notes TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS Tree_Monitoring_Records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tree_id INTEGER NOT NULL REFERENCES Trees(id) ON DELETE CASCADE,
        volunteer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        monitoring_date TEXT NOT NULL,
        tree_condition TEXT NOT NULL DEFAULT 'Healthy' CHECK(tree_condition IN ('Healthy', 'Needs Attention', 'Not Surviving')),
        photograph_url TEXT,
        observations TEXT,
        maintenance_notes TEXT,
        notes TEXT,
        latitude REAL,
        longitude REAL,
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS Drive_Survival_Reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        drive_id INTEGER NOT NULL REFERENCES Plantation_Drives(id) ON DELETE CASCADE,
        volunteer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        total_trees_planted INTEGER NOT NULL,
        total_trees_alive INTEGER NOT NULL DEFAULT 0,
        total_trees_dead INTEGER NOT NULL DEFAULT 0,
        total_trees_needing_attention INTEGER NOT NULL DEFAULT 0,
        unclassified_trees INTEGER NOT NULL DEFAULT 0,
        monitoring_date TEXT NOT NULL,
        notes TEXT,
        photo_url TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS Tree_Photos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tree_id INTEGER NOT NULL REFERENCES Trees(id) ON DELETE CASCADE,
        monitoring_record_id INTEGER REFERENCES Tree_Monitoring_Records(id) ON DELETE SET NULL,
        uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        photo_url TEXT NOT NULL,
        caption TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS plantation_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        record_code TEXT NOT NULL UNIQUE,
        drive_id INTEGER REFERENCES Plantation_Drives(id) ON DELETE SET NULL,
        location_id INTEGER NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
        species TEXT NOT NULL,
        planted_date TEXT NOT NULL,
        trees_planted INTEGER NOT NULL,
        healthy_count INTEGER NOT NULL DEFAULT 0,
        unhealthy_count INTEGER NOT NULL DEFAULT 0,
        dead_count INTEGER NOT NULL DEFAULT 0,
        growth_stage TEXT NOT NULL DEFAULT 'Sapling' CHECK(growth_stage IN ('Sapling', 'Young', 'Mature')),
        organization TEXT NOT NULL,
        recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        notes TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS photos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        drive_id INTEGER REFERENCES Plantation_Drives(id) ON DELETE CASCADE,
        location_id INTEGER REFERENCES locations(id) ON DELETE SET NULL,
        uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        file_url TEXT NOT NULL,
        caption TEXT,
        latitude REAL,
        longitude REAL,
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS feedback (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        drive_id INTEGER NOT NULL REFERENCES Plantation_Drives(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        rating INTEGER NOT NULL DEFAULT 5,
        comment TEXT NOT NULL,
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        report_code TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        drive_id INTEGER REFERENCES Plantation_Drives(id) ON DELETE SET NULL,
        location_id INTEGER REFERENCES locations(id) ON DELETE SET NULL,
        generated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        date_from TEXT,
        date_to TEXT,
        total_trees INTEGER NOT NULL DEFAULT 0,
        survival_rate REAL NOT NULL DEFAULT 0,
        co2_kg REAL NOT NULL DEFAULT 0,
        format TEXT NOT NULL DEFAULT 'combined' CHECK(format IN ('pdf', 'excel', 'combined')),
        drive_file_id TEXT,
        drive_folder_id TEXT,
        drive_web_link TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS Carbon_Absorption_Rates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        species TEXT NOT NULL,
        age_category TEXT NOT NULL DEFAULT 'Sapling' CHECK(age_category IN ('Sapling', 'Young', 'Mature')),
        annual_co2_kg REAL NOT NULL,
        source TEXT NOT NULL,
        effective_date TEXT NOT NULL,
        notes TEXT,
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at TEXT DEFAULT (datetime('now')),
        UNIQUE(species, age_category)
      );

      CREATE TABLE IF NOT EXISTS Tree_Carbon_Offset (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tree_id INTEGER NOT NULL UNIQUE REFERENCES Trees(id) ON DELETE CASCADE,
        tree_uid TEXT NOT NULL UNIQUE,
        drive_id INTEGER NOT NULL REFERENCES Plantation_Drives(id) ON DELETE CASCADE,
        species TEXT NOT NULL,
        age_category TEXT NOT NULL DEFAULT 'Sapling' CHECK(age_category IN ('Sapling', 'Young', 'Mature')),
        latest_verified_condition TEXT NOT NULL DEFAULT 'Unverified',
        latest_monitoring_record_id INTEGER,
        latest_monitoring_date TEXT,
        annual_co2_kg REAL NOT NULL DEFAULT 0,
        estimated_annual_co2_kg REAL NOT NULL DEFAULT 0,
        rate_source TEXT NOT NULL,
        calculation_method TEXT NOT NULL,
        calculation_date TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS Carbon_Offset_History (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        trigger_event TEXT NOT NULL,
        tree_id INTEGER REFERENCES Trees(id) ON DELETE SET NULL,
        drive_id INTEGER REFERENCES Plantation_Drives(id) ON DELETE SET NULL,
        total_trees_planted INTEGER NOT NULL DEFAULT 0,
        alive_trees_count INTEGER NOT NULL DEFAULT 0,
        needs_attention_count INTEGER NOT NULL DEFAULT 0,
        not_surviving_count INTEGER NOT NULL DEFAULT 0,
        unverified_trees_count INTEGER NOT NULL DEFAULT 0,
        estimated_annual_co2_kg REAL NOT NULL DEFAULT 0,
        estimated_annual_co2_tonnes REAL NOT NULL DEFAULT 0,
        calculation_date TEXT DEFAULT (datetime('now')),
        recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        notes TEXT
      );
    `);

    const ensureSqliteCol = (table: string, col: string, ddl: string) => {
      const cols = this.sqlite!.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
      if (!cols.some((c) => c.name === col)) {
        this.sqlite!.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
      }
    };
    ensureSqliteCol('Trees', 'initial_condition', "initial_condition TEXT NOT NULL DEFAULT 'Healthy'");
    ensureSqliteCol('Trees', 'age_category', "age_category TEXT NOT NULL DEFAULT 'Sapling'");
    ensureSqliteCol('Trees', 'plantation_spot', 'plantation_spot TEXT');
    ensureSqliteCol('Trees', 'photo_url', 'photo_url TEXT');
    ensureSqliteCol('Trees', 'qr_code_url', 'qr_code_url TEXT');
    ensureSqliteCol('Trees', 'public_passport_url', 'public_passport_url TEXT');
    ensureSqliteCol('Trees', 'maintenance_notes', 'maintenance_notes TEXT');
    ensureSqliteCol('Tree_Monitoring_Records', 'photograph_url', 'photograph_url TEXT');
    ensureSqliteCol('Tree_Monitoring_Records', 'observations', 'observations TEXT');
    ensureSqliteCol('Tree_Monitoring_Records', 'maintenance_notes', 'maintenance_notes TEXT');

    this.sqlite.exec(`
      UPDATE Trees
      SET plantation_spot = COALESCE(NULLIF(plantation_spot, ''), location_name),
          qr_code_url = COALESCE(NULLIF(qr_code_url, ''), '/uploads/qr/' || tree_uid || '.png'),
          public_passport_url = COALESCE(NULLIF(public_passport_url, ''), '/?tree=' || tree_uid)
      WHERE plantation_spot IS NULL OR qr_code_url IS NULL OR public_passport_url IS NULL;
    `);

    const ratesCount = this.sqlite.prepare('SELECT COUNT(*) as c FROM Carbon_Absorption_Rates').get() as { c: number };
    if (ratesCount.c === 0) {
      this.sqlite.exec(`
        INSERT OR IGNORE INTO Carbon_Absorption_Rates (species, age_category, annual_co2_kg, source, effective_date, notes) VALUES
          ('Neem', 'Sapling', 10.0, 'Forest Survey of India & IPCC Tier-1 Agroforestry Allometric Estimate (0-2 yrs)', '2026-01-01', 'Baseline sapling establishment rate for Azadirachta indica'),
          ('Neem', 'Young', 18.0, 'Forest Survey of India & IPCC Tier-1 Agroforestry Allometric Estimate (2-5 yrs)', '2026-01-01', 'Active vegetative canopy expansion stage'),
          ('Neem', 'Mature', 22.0, 'ICRAF Tropical Urban Tree Carbon Sequestration Guidelines (5+ yrs)', '2026-01-01', 'Established semi-arid shade canopy rate'),
          ('Banyan', 'Sapling', 12.0, 'National Botanical Research Institute Urban Flora Benchmark (0-2 yrs)', '2026-01-01', 'Ficus benghalensis early establishment'),
          ('Banyan', 'Young', 22.0, 'National Botanical Research Institute Urban Flora Benchmark (2-5 yrs)', '2026-01-01', 'Rapid aerial root and crown expansion'),
          ('Banyan', 'Mature', 30.0, 'ICRAF Long-Lived Ficus Canopy Sequestration Estimate (5+ yrs)', '2026-01-01', 'High biomass heritage canopy rate'),
          ('Teak', 'Sapling', 10.0, 'IPCC GPG Land-Use Hardwood Plantation Benchmark (0-2 yrs)', '2026-01-01', 'Tectona grandis initial growth phase'),
          ('Teak', 'Young', 19.0, 'IPCC GPG Land-Use Hardwood Plantation Benchmark (2-5 yrs)', '2026-01-01', 'Juvenile hardwood stem accumulation'),
          ('Teak', 'Mature', 25.0, 'Forest Research Institute India Hardwood Mean Annual Increment (5+ yrs)', '2026-01-01', 'Dense timber sequestration rate'),
          ('Mango', 'Sapling', 8.5, 'ICAR Tropical Orchard Biomass Assessment (0-2 yrs)', '2026-01-01', 'Mangifera indica grafted sapling rate'),
          ('Mango', 'Young', 15.0, 'ICAR Tropical Orchard Biomass Assessment (2-5 yrs)', '2026-01-01', 'Pre-fruiting canopy development'),
          ('Mango', 'Mature', 20.0, 'FAO Agroforestry Fruit-Tree Carbon Reference (5+ yrs)', '2026-01-01', 'Mature fruiting orchard canopy'),
          ('Bamboo', 'Sapling', 14.0, 'INBAR Bamboo Carbon Sequestration Assessment (0-2 yrs)', '2026-01-01', 'Fast culm rhizome establishment'),
          ('Bamboo', 'Young', 26.0, 'INBAR Bamboo Carbon Sequestration Assessment (2-5 yrs)', '2026-01-01', 'High biomass clump expansion'),
          ('Bamboo', 'Mature', 35.0, 'INBAR Clump-Forming Bamboo Annual Biomass Estimate (5+ yrs)', '2026-01-01', 'Mature riparian bamboo cluster'),
          ('Arjun', 'Sapling', 10.5, 'Indian Council of Forestry Research Riparian Benchmark (0-2 yrs)', '2026-01-01', 'Terminalia arjuna sapling establishment'),
          ('Arjun', 'Young', 19.0, 'Indian Council of Forestry Research Riparian Benchmark (2-5 yrs)', '2026-01-01', 'Riverbank moisture-assisted growth'),
          ('Arjun', 'Mature', 24.0, 'ICFRE Native Riparian Tree Carbon Guideline (5+ yrs)', '2026-01-01', 'Mature riparian shade tree'),
          ('Pongamia', 'Sapling', 9.0, 'TERI Semi-Arid Afforestation Carbon Study (0-2 yrs)', '2026-01-01', 'Pongamia pinnata drought-hardy sapling'),
          ('Pongamia', 'Young', 16.0, 'TERI Semi-Arid Afforestation Carbon Study (2-5 yrs)', '2026-01-01', 'Nitrogen-fixing canopy expansion'),
          ('Pongamia', 'Mature', 21.0, 'TERI Bio-Energy & Agroforestry Sequestration Reference (5+ yrs)', '2026-01-01', 'Established hardy dryland canopy'),
          ('Default', 'Sapling', 10.0, 'IPCC Tier-1 Default Tropical/Subtropical Sapling Estimate (0-2 yrs)', '2026-01-01', 'Fallback rate for unlisted native species'),
          ('Default', 'Young', 16.0, 'IPCC Tier-1 Default Tropical/Subtropical Young Tree Estimate (2-5 yrs)', '2026-01-01', 'Fallback rate for unlisted native species'),
          ('Default', 'Mature', 21.0, 'IPCC Tier-1 Default Tropical/Subtropical Mature Tree Estimate (5+ yrs)', '2026-01-01', 'Fallback rate for unlisted native species');
      `);
    }

    const countLoc = this.sqlite.prepare('SELECT COUNT(*) as c FROM locations').get() as { c: number };
    if (countLoc.c === 0) {
      this.sqlite.exec(`
        INSERT OR IGNORE INTO roles (name, description) VALUES
          ('admin', 'System administrator: create & manage plantation drives, review volunteer monitoring updates, manage locations & reports'),
          ('volunteer', 'Join published plantation drives, plant and monitor trees, upload tree photos, and record health updates');

        INSERT INTO locations (id, name, address, city, state, latitude, longitude, area_hectares, soil_type) VALUES
          (1, 'Cubbon Park, Bengaluru', 'Kasturba Road, Behind High Court, Sampangi Rama Nagar', 'Bengaluru', 'Karnataka', 12.976, 77.592, 4.5, 'Red Loam'),
          (2, 'Lalbagh, Bengaluru', 'Mavalli, Lalbagh Botanical Garden South Gate', 'Bengaluru', 'Karnataka', 12.951, 77.585, 3.2, 'Fertile Alluvial'),
          (3, 'Nagarhole Buffer, Mysuru', 'Hunsur-Nagarhole Forest Fringe Rd, Veeranahosahalli', 'Mysuru', 'Karnataka', 12.05, 76.15, 12.0, 'Forest Loam'),
          (4, 'Kaveri Riverbank, Srirangapatna', 'Paschima Vahini Riverfront, Kaveri Basin', 'Srirangapatna', 'Karnataka', 12.42, 76.69, 6.8, 'Riverine Silt'),
          (5, 'Doddaballapur Farms', 'NH-648 Agro-Forestry Corridor, Devanahalli Taluk', 'Doddaballapur', 'Karnataka', 13.29, 77.54, 5.1, 'Sandy Loam'),
          (6, 'Hosur Road Lake Edge', 'Singasandra Lake Restoration Belt, Ward 191', 'Bengaluru', 'Karnataka', 12.84, 77.68, 2.75, 'Clay Loam'),
          (7, 'Tumakuru Wasteland', 'Sira Road Greening Zone, Industrial Buffer', 'Tumakuru', 'Karnataka', 13.34, 77.10, 9.4, 'Laterite'),
          (8, 'Mangaluru Campus', 'Konaje University Eco Corridor, Mangaluru', 'Mangaluru', 'Karnataka', 12.91, 74.86, 2.1, 'Coastal Laterite');

        INSERT INTO Plantation_Drives (id, drive_code, title, description, drive_date, drive_time, location_id, location_name, latitude, longitude, target_trees, species, volunteer_capacity, instructions, image_url, status) VALUES
          (1, 'DRV-101', 'Cubbon Park Monsoon Canopy Drive', 'Native Neem and shade-tree restoration along pedestrian avenues in Cubbon Park.', '2024-07-14', '07:30', 1, 'Cubbon Park, Bengaluru', 12.976, 77.592, 1200, 'Neem', 60, 'Dig 45cm pits, mix 2kg compost, install bamboo tree guard, water 10L immediately.', '/src/assets/images/sapling_planting_drive_1797397339404.jpg', 'completed'),
          (2, 'DRV-102', 'Lalbagh Heritage Banyan Grove', 'Long-lived Ficus benghalensis heritage grove expansion near the south lake.', '2024-09-02', '08:00', 2, 'Lalbagh, Bengaluru', 12.951, 77.585, 300, 'Banyan', 35, 'Maintain 8m spacing between saplings for wide canopy growth.', '/src/assets/images/urban_forest_growth_1797397338884.jpg', 'completed'),
          (3, 'DRV-103', 'Kaveri Riverbank Bamboo Shield', 'Riparian Bamboo stabilization drive to prevent topsoil erosion.', '2025-08-11', '07:00', 4, 'Kaveri Riverbank, Srirangapatna', 12.42, 76.69, 1800, 'Bamboo', 80, 'Plant along contour lines 3m above high-water mark; tag each cluster with GPS.', '/src/assets/images/hero_plantation_canopy_1797397338166.jpg', 'completed'),
          (4, 'DRV-104', 'Kaveri Basin Winter Biodiversity Drive', 'Multi-species riverfront restoration with community volunteers.', '2027-01-24', '07:30', 4, 'Kaveri Riverbank, Srirangapatna', 12.42, 76.69, 1000, 'Neem, Arjun, Bamboo', 60, 'Bring reusable water bottles and gloves. Saplings and spades provided on site.', '/src/assets/images/hero_plantation_canopy_1797397338166.jpg', 'published'),
          (5, 'DRV-105', 'Bengaluru Urban Heat-Island Mitigation', 'Shaded avenue Neem & Arjun plantation along Hosur lake corridor.', '2027-02-14', '08:00', 6, 'Hosur Road Lake Edge', 12.84, 77.68, 800, 'Neem, Arjun', 45, 'Check soil moisture, mulch base with dry leaves, record exact GPS tag per tree.', '/src/assets/images/sapling_planting_drive_1797397339404.jpg', 'published');

        INSERT INTO Trees (id, tree_uid, drive_id, tree_name, species, scientific_name, planting_date, location_name, plantation_spot, latitude, longitude, initial_condition, current_condition, photo_url, qr_code_url, public_passport_url, maintenance_notes) VALUES
          (1, 'GT360-T-1001', 1, 'Cubbon Neem #1', 'Neem', 'Azadirachta indica', '2024-07-14', 'Cubbon Park, Bengaluru', 'Cubbon Park, Bengaluru', 12.97612, 77.59215, 'Healthy', 'Healthy', '/src/assets/images/sapling_planting_drive_1797397339404.jpg', '/uploads/qr/GT360-T-1001.png', '/?tree=GT360-T-1001', 'Bamboo guard installed, 2kg compost mixed in pit.'),
          (2, 'GT360-T-1002', 2, 'Lalbagh Heritage Banyan #1', 'Banyan', 'Ficus benghalensis', '2024-09-02', 'Lalbagh, Bengaluru', 'Lalbagh, Bengaluru', 12.95111, 77.58524, 'Healthy', 'Healthy', '/src/assets/images/urban_forest_growth_1797397338884.jpg', '/uploads/qr/GT360-T-1002.png', '/?tree=GT360-T-1002', 'Tree guard intact, weekly drip irrigation active.'),
          (3, 'GT360-T-1003', 3, 'Kaveri Riparian Bamboo #1', 'Bamboo', 'Bambusoideae', '2025-08-11', 'Kaveri Riverbank, Srirangapatna', 'Kaveri Riverbank, Srirangapatna', 12.4203, 76.69018, 'Healthy', 'Needs Attention', '/src/assets/images/hero_plantation_canopy_1797397338166.jpg', '/uploads/qr/GT360-T-1003.png', '/?tree=GT360-T-1003', 'Contour line planting with dry leaf mulch.');

        INSERT INTO Tree_Monitoring_Records (id, tree_id, monitoring_date, tree_condition, photograph_url, observations, maintenance_notes, notes, latitude, longitude) VALUES
          (1, 1, '2025-01-15', 'Healthy', '/src/assets/images/sapling_planting_drive_1797397339404.jpg', 'Strong central stem, 1.8m height.', 'Drip irrigation line clear and active.', 'Strong central stem, 1.8m height, drip irrigation line clear.', 12.97612, 77.59215),
          (2, 2, '2025-02-10', 'Healthy', '/src/assets/images/urban_forest_growth_1797397338884.jpg', 'New aerial root shoots observed.', 'Tree guard intact; weeded base.', 'New aerial root shoots observed; tree guard intact.', 12.95111, 77.58524),
          (3, 3, '2026-01-20', 'Needs Attention', '/src/assets/images/hero_plantation_canopy_1797397338166.jpg', 'Dry topsoil near embankment.', 'Scheduled extra mulching and watering.', 'Dry topsoil near embankment; scheduled extra mulching and watering.', 12.4203, 76.69018);

        INSERT INTO Tree_Photos (id, tree_id, monitoring_record_id, photo_url, caption) VALUES
          (1, 1, 1, '/src/assets/images/sapling_planting_drive_1797397339404.jpg', 'Neem sapling establishment at Cubbon Park'),
          (2, 2, 2, '/src/assets/images/urban_forest_growth_1797397338884.jpg', 'Thriving Banyan canopy at Lalbagh'),
          (3, 3, 3, '/src/assets/images/hero_plantation_canopy_1797397338166.jpg', 'Kaveri riverbank Bamboo planting corridor');

        INSERT INTO plantation_records (id, record_code, drive_id, location_id, species, planted_date, trees_planted, healthy_count, unhealthy_count, dead_count, growth_stage, organization, notes) VALUES
          (1, 'TR-1001', 1, 1, 'Neem', '2024-07-14', 1200, 1040, 90, 70, 'Mature', 'Green Bengaluru Trust', 'Quarterly mulch and drip check completed.'),
          (2, 'TR-1002', 2, 2, 'Banyan', '2024-09-02', 300, 270, 20, 10, 'Mature', 'City Parks Dept', 'Protected with bamboo tree guards.'),
          (3, 'TR-1003', NULL, 3, 'Teak', '2025-06-20', 2500, 2050, 300, 150, 'Young', 'Forest Dept Karnataka', 'Strong post-monsoon establishment.'),
          (4, 'TR-1004', 3, 4, 'Bamboo', '2025-08-11', 1800, 1500, 200, 100, 'Young', 'River Care Collective', 'Rapid culm sprouting along bank.'),
          (5, 'TR-1005', NULL, 5, 'Mango', '2025-11-05', 900, 760, 90, 50, 'Sapling', 'Rural Farmers Co-op', 'Grafted native varieties irrigated weekly.'),
          (6, 'TR-1006', NULL, 6, 'Arjun', '2026-01-18', 650, 520, 80, 50, 'Sapling', 'Lake Revival Group', 'Riparian moisture supporting high survival.'),
          (7, 'TR-1007', NULL, 7, 'Pongamia', '2026-03-09', 2000, 1580, 260, 160, 'Sapling', 'Green India Mission', 'Hardiness well suited to dry laterite.'),
          (8, 'TR-1008', NULL, 8, 'Neem', '2026-05-22', 500, 445, 40, 15, 'Sapling', 'College Eco Club', 'Student volunteer watering roster active.');

        INSERT INTO photos (drive_id, location_id, file_url, caption, latitude, longitude) VALUES
          (3, 4, '/src/assets/images/hero_plantation_canopy_1797397338166.jpg', 'Kaveri riverbank restoration planting line along Paschima Vahini.', 12.42, 76.69),
          (1, 1, '/src/assets/images/sapling_planting_drive_1797397339404.jpg', 'Community volunteers planting Neem and Banyan saplings.', 12.976, 77.592),
          (2, 2, '/src/assets/images/urban_forest_growth_1797397338884.jpg', 'Thriving urban woodland canopy after two monsoons.', 12.951, 77.585);
      `);
    }
  }

  async query(sql: string, params: any[] = []): Promise<QueryResult> {
    if (this.clientType === 'mysql' && this.mysqlPool) {
      const [rows] = await this.mysqlPool.execute(sql, params);
      return { rows: Array.isArray(rows) ? rows : [] };
    }
    if (!this.sqlite) throw new Error('Database not initialized');
    const stmt = this.sqlite.prepare(sql);
    const rows = stmt.all(...params);
    return { rows };
  }

  async execute(sql: string, params: any[] = []): Promise<QueryResult> {
    if (this.clientType === 'mysql' && this.mysqlPool) {
      const [result] = (await this.mysqlPool.execute(sql, params)) as any;
      return {
        rows: [],
        insertId: result?.insertId,
        affectedRows: result?.affectedRows,
      };
    }
    if (!this.sqlite) throw new Error('Database not initialized');
    const stmt = this.sqlite.prepare(sql);
    const info = stmt.run(...params);
    return {
      rows: [],
      insertId: Number(info.lastInsertRowid),
      affectedRows: info.changes,
    };
  }

  async transaction<T>(fn: (tx: DbRunner) => Promise<T>): Promise<T> {
    if (this.clientType === 'mysql' && this.mysqlPool) {
      const conn = await this.mysqlPool.getConnection();
      await conn.beginTransaction();
      const txRunner: DbRunner = {
        query: async (sql: string, params: any[] = []) => {
          const [rows] = await conn.execute(sql, params);
          return { rows: Array.isArray(rows) ? rows : [] };
        },
        execute: async (sql: string, params: any[] = []) => {
          const [result] = (await conn.execute(sql, params)) as any;
          return {
            rows: [],
            insertId: result?.insertId,
            affectedRows: result?.affectedRows,
          };
        },
      };
      try {
        const result = await fn(txRunner);
        await conn.commit();
        return result;
      } catch (err) {
        try {
          await conn.rollback();
        } catch {
          // ignore rollback error
        }
        throw err;
      } finally {
        conn.release();
      }
    }

    if (!this.sqlite) throw new Error('Database not initialized');

    let releaseLock!: () => void;
    const prev = this.sqliteTxQueue;
    this.sqliteTxQueue = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    await prev;

    try {
      this.sqlite.exec('BEGIN IMMEDIATE');
      const result = await fn(this);
      this.sqlite.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        if (this.sqlite.inTransaction) {
          this.sqlite.exec('ROLLBACK');
        }
      } catch {
        // ignore rollback error
      }
      throw err;
    } finally {
      releaseLock();
    }
  }
}

export const db = new UnifiedDatabase();
