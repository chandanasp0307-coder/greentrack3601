-- GreenTrack 360 - Complete MySQL 8.0 Database Schema & Seed Data
-- Includes Plantation_Drives, Volunteer_Registrations, Trees, Tree_Monitoring_Records, Tree_Photos

CREATE DATABASE IF NOT EXISTS greentrack360
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE greentrack360;

-- 1. Roles lookup table (Strictly Admin & Volunteer)
CREATE TABLE IF NOT EXISTS roles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name ENUM('admin', 'volunteer') NOT NULL UNIQUE,
  description VARCHAR(255) NOT NULL
) ENGINE=InnoDB;

INSERT IGNORE INTO roles (name, description) VALUES
  ('admin', 'System administrator: create & manage plantation drives, review volunteer monitoring updates, manage locations & reports'),
  ('volunteer', 'Join published plantation drives, plant and monitor trees, upload tree photos, and record health updates');

-- 2. Users table
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin', 'volunteer') NOT NULL DEFAULT 'volunteer',
  phone VARCHAR(40) DEFAULT NULL,
  organization VARCHAR(160) DEFAULT NULL,
  status ENUM('active', 'suspended') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_users_role (role)
) ENGINE=InnoDB;

-- 3. Plantation Locations table
CREATE TABLE IF NOT EXISTS locations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  address VARCHAR(255) NOT NULL,
  city VARCHAR(100) NOT NULL,
  state VARCHAR(100) NOT NULL,
  latitude DECIMAL(10, 6) NOT NULL,
  longitude DECIMAL(10, 6) NOT NULL,
  area_hectares DECIMAL(8, 2) DEFAULT 1.00,
  soil_type VARCHAR(80) DEFAULT 'Loamy',
  added_by INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_locations_user FOREIGN KEY (added_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_locations_coords (latitude, longitude)
) ENGINE=InnoDB;

-- 4. Plantation_Drives table
CREATE TABLE IF NOT EXISTS Plantation_Drives (
  id INT AUTO_INCREMENT PRIMARY KEY,
  drive_code VARCHAR(24) NOT NULL UNIQUE,
  title VARCHAR(180) NOT NULL,
  description TEXT,
  drive_date DATE NOT NULL,
  drive_time VARCHAR(20) NOT NULL DEFAULT '08:00',
  location_id INT DEFAULT NULL,
  location_name VARCHAR(180) NOT NULL,
  latitude DECIMAL(10, 6) NOT NULL,
  longitude DECIMAL(10, 6) NOT NULL,
  target_trees INT NOT NULL DEFAULT 100,
  species VARCHAR(160) NOT NULL DEFAULT 'Neem',
  volunteer_capacity INT NOT NULL DEFAULT 50,
  instructions TEXT,
  image_url VARCHAR(500) DEFAULT NULL,
  status ENUM('draft', 'published', 'cancelled', 'completed') NOT NULL DEFAULT 'draft',
  created_by INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_drives_location FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE SET NULL,
  CONSTRAINT fk_drives_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_drives_status (status),
  INDEX idx_drives_date (drive_date)
) ENGINE=InnoDB;

-- 5. Volunteer_Registrations table
CREATE TABLE IF NOT EXISTS Volunteer_Registrations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  drive_id INT NOT NULL,
  user_id INT NOT NULL,
  status ENUM('registered', 'cancelled') NOT NULL DEFAULT 'registered',
  registered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_drive_volunteer (drive_id, user_id),
  CONSTRAINT fk_vreg_drive FOREIGN KEY (drive_id) REFERENCES Plantation_Drives(id) ON DELETE CASCADE,
  CONSTRAINT fk_vreg_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 6. Trees table (Each registered tree has a unique Tree ID & permanent QR URL)
CREATE TABLE IF NOT EXISTS Trees (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tree_uid VARCHAR(32) NOT NULL UNIQUE,
  drive_id INT NOT NULL,
  volunteer_id INT DEFAULT NULL,
  tree_name VARCHAR(140) NOT NULL,
  species VARCHAR(100) NOT NULL,
  scientific_name VARCHAR(160) DEFAULT NULL,
  planting_date DATE NOT NULL,
  location_name VARCHAR(180) NOT NULL,
  plantation_spot VARCHAR(180) DEFAULT NULL,
  latitude DECIMAL(10, 6) NOT NULL,
  longitude DECIMAL(10, 6) NOT NULL,
  initial_condition ENUM('Healthy', 'Needs Attention', 'Not Surviving') NOT NULL DEFAULT 'Healthy',
  current_condition ENUM('Healthy', 'Needs Attention', 'Not Surviving') NOT NULL DEFAULT 'Healthy',
  age_category ENUM('Sapling', 'Young', 'Mature') NOT NULL DEFAULT 'Sapling',
  photo_url VARCHAR(500) DEFAULT NULL,
  qr_code_url VARCHAR(500) DEFAULT NULL,
  public_passport_url VARCHAR(500) DEFAULT NULL,
  maintenance_notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_trees_drive FOREIGN KEY (drive_id) REFERENCES Plantation_Drives(id) ON DELETE CASCADE,
  CONSTRAINT fk_trees_volunteer FOREIGN KEY (volunteer_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_trees_drive (drive_id),
  INDEX idx_trees_condition (current_condition)
) ENGINE=InnoDB;

-- 7. Tree_Monitoring_Records table (Full chronological audit history per tree)
CREATE TABLE IF NOT EXISTS Tree_Monitoring_Records (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tree_id INT NOT NULL,
  volunteer_id INT DEFAULT NULL,
  monitoring_date DATE NOT NULL,
  tree_condition ENUM('Healthy', 'Needs Attention', 'Not Surviving') NOT NULL DEFAULT 'Healthy',
  photograph_url VARCHAR(500) DEFAULT NULL,
  observations TEXT,
  maintenance_notes TEXT,
  notes TEXT,
  latitude DECIMAL(10, 6) DEFAULT NULL,
  longitude DECIMAL(10, 6) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tmr_tree FOREIGN KEY (tree_id) REFERENCES Trees(id) ON DELETE CASCADE,
  CONSTRAINT fk_tmr_volunteer FOREIGN KEY (volunteer_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_tmr_tree_date (tree_id, monitoring_date)
) ENGINE=InnoDB;

-- 7b. Drive_Survival_Reports table (Historical volunteer survival count updates per drive)
CREATE TABLE IF NOT EXISTS Drive_Survival_Reports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  drive_id INT NOT NULL,
  volunteer_id INT NOT NULL,
  total_trees_planted INT NOT NULL,
  total_trees_alive INT NOT NULL DEFAULT 0,
  total_trees_dead INT NOT NULL DEFAULT 0,
  total_trees_needing_attention INT NOT NULL DEFAULT 0,
  unclassified_trees INT NOT NULL DEFAULT 0,
  monitoring_date DATE NOT NULL,
  notes TEXT,
  photo_url VARCHAR(500) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_dsr_drive FOREIGN KEY (drive_id) REFERENCES Plantation_Drives(id) ON DELETE CASCADE,
  CONSTRAINT fk_dsr_volunteer FOREIGN KEY (volunteer_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_dsr_drive_date (drive_id, monitoring_date)
) ENGINE=InnoDB;

-- 8. Tree_Photos table
CREATE TABLE IF NOT EXISTS Tree_Photos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tree_id INT NOT NULL,
  monitoring_record_id INT DEFAULT NULL,
  uploaded_by INT DEFAULT NULL,
  photo_url VARCHAR(500) NOT NULL,
  caption VARCHAR(255) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tphotos_tree FOREIGN KEY (tree_id) REFERENCES Trees(id) ON DELETE CASCADE,
  CONSTRAINT fk_tphotos_record FOREIGN KEY (monitoring_record_id) REFERENCES Tree_Monitoring_Records(id) ON DELETE SET NULL,
  CONSTRAINT fk_tphotos_user FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 9. Aggregate Plantation Records table (for species-level carbon & historical logs)
CREATE TABLE IF NOT EXISTS plantation_records (
  id INT AUTO_INCREMENT PRIMARY KEY,
  record_code VARCHAR(24) NOT NULL UNIQUE,
  drive_id INT DEFAULT NULL,
  location_id INT NOT NULL,
  species VARCHAR(100) NOT NULL,
  planted_date DATE NOT NULL,
  trees_planted INT NOT NULL,
  healthy_count INT NOT NULL DEFAULT 0,
  unhealthy_count INT NOT NULL DEFAULT 0,
  dead_count INT NOT NULL DEFAULT 0,
  growth_stage ENUM('Sapling', 'Young', 'Mature') NOT NULL DEFAULT 'Sapling',
  organization VARCHAR(160) NOT NULL,
  recorded_by INT DEFAULT NULL,
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_records_drive FOREIGN KEY (drive_id) REFERENCES Plantation_Drives(id) ON DELETE SET NULL,
  CONSTRAINT fk_records_location FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE CASCADE,
  CONSTRAINT fk_records_user FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 10. General Site Photos table
CREATE TABLE IF NOT EXISTS photos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  drive_id INT DEFAULT NULL,
  location_id INT DEFAULT NULL,
  uploaded_by INT DEFAULT NULL,
  file_url VARCHAR(500) NOT NULL,
  caption VARCHAR(255) DEFAULT NULL,
  latitude DECIMAL(10, 6) DEFAULT NULL,
  longitude DECIMAL(10, 6) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_photos_drive FOREIGN KEY (drive_id) REFERENCES Plantation_Drives(id) ON DELETE CASCADE,
  CONSTRAINT fk_photos_location FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE SET NULL,
  CONSTRAINT fk_photos_user FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 11. Volunteer Feedback table
CREATE TABLE IF NOT EXISTS feedback (
  id INT AUTO_INCREMENT PRIMARY KEY,
  drive_id INT NOT NULL,
  user_id INT NOT NULL,
  rating TINYINT NOT NULL DEFAULT 5,
  comment TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_feedback_drive FOREIGN KEY (drive_id) REFERENCES Plantation_Drives(id) ON DELETE CASCADE,
  CONSTRAINT fk_feedback_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 12. Reports & Google Drive Uploads table
CREATE TABLE IF NOT EXISTS reports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  report_code VARCHAR(32) NOT NULL UNIQUE,
  title VARCHAR(200) NOT NULL,
  drive_id INT DEFAULT NULL,
  location_id INT DEFAULT NULL,
  generated_by INT DEFAULT NULL,
  date_from DATE DEFAULT NULL,
  date_to DATE DEFAULT NULL,
  total_trees INT NOT NULL DEFAULT 0,
  survival_rate DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
  co2_kg DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  format ENUM('pdf', 'excel', 'combined') NOT NULL DEFAULT 'combined',
  drive_file_id VARCHAR(180) DEFAULT NULL,
  drive_folder_id VARCHAR(180) DEFAULT NULL,
  drive_web_link VARCHAR(500) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_reports_drive FOREIGN KEY (drive_id) REFERENCES Plantation_Drives(id) ON DELETE SET NULL,
  CONSTRAINT fk_reports_location FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE SET NULL,
  CONSTRAINT fk_reports_user FOREIGN KEY (generated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 13. Carbon_Absorption_Rates (Configurable species & age annual CO2 estimates)
CREATE TABLE IF NOT EXISTS Carbon_Absorption_Rates (
  id INT AUTO_INCREMENT PRIMARY KEY,
  species VARCHAR(100) NOT NULL,
  age_category ENUM('Sapling', 'Young', 'Mature') NOT NULL DEFAULT 'Sapling',
  annual_co2_kg DECIMAL(10, 2) NOT NULL,
  source VARCHAR(255) NOT NULL,
  effective_date DATE NOT NULL,
  notes TEXT,
  updated_by INT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_carbon_species_age (species, age_category),
  CONSTRAINT fk_carbon_rates_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 14. Tree_Carbon_Offset (1 unique row per Tree ID, prevents duplicate counting)
CREATE TABLE IF NOT EXISTS Tree_Carbon_Offset (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tree_id INT NOT NULL UNIQUE,
  tree_uid VARCHAR(32) NOT NULL UNIQUE,
  drive_id INT NOT NULL,
  species VARCHAR(100) NOT NULL,
  age_category ENUM('Sapling', 'Young', 'Mature') NOT NULL DEFAULT 'Sapling',
  latest_verified_condition VARCHAR(32) NOT NULL DEFAULT 'Unverified',
  latest_monitoring_record_id INT DEFAULT NULL,
  latest_monitoring_date DATE DEFAULT NULL,
  annual_co2_kg DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  estimated_annual_co2_kg DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  rate_source VARCHAR(255) NOT NULL,
  calculation_method VARCHAR(255) NOT NULL,
  calculation_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tco_tree FOREIGN KEY (tree_id) REFERENCES Trees(id) ON DELETE CASCADE,
  CONSTRAINT fk_tco_drive FOREIGN KEY (drive_id) REFERENCES Plantation_Drives(id) ON DELETE CASCADE,
  INDEX idx_tco_drive (drive_id),
  INDEX idx_tco_condition (latest_verified_condition)
) ENGINE=InnoDB;

-- 15. Carbon_Offset_History (Chronological portfolio CO2 snapshots & trend log)
CREATE TABLE IF NOT EXISTS Carbon_Offset_History (
  id INT AUTO_INCREMENT PRIMARY KEY,
  trigger_event VARCHAR(100) NOT NULL,
  tree_id INT DEFAULT NULL,
  drive_id INT DEFAULT NULL,
  total_trees_planted INT NOT NULL DEFAULT 0,
  alive_trees_count INT NOT NULL DEFAULT 0,
  needs_attention_count INT NOT NULL DEFAULT 0,
  not_surviving_count INT NOT NULL DEFAULT 0,
  unverified_trees_count INT NOT NULL DEFAULT 0,
  estimated_annual_co2_kg DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
  estimated_annual_co2_tonnes DECIMAL(12, 4) NOT NULL DEFAULT 0.0000,
  calculation_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  recorded_by INT DEFAULT NULL,
  notes TEXT,
  CONSTRAINT fk_coh_tree FOREIGN KEY (tree_id) REFERENCES Trees(id) ON DELETE SET NULL,
  CONSTRAINT fk_coh_drive FOREIGN KEY (drive_id) REFERENCES Plantation_Drives(id) ON DELETE SET NULL,
  CONSTRAINT fk_coh_user FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_coh_date (calculation_date)
) ENGINE=InnoDB;

-- Seed default scientifically sourced annual CO2 absorption assumptions (kg CO2/tree/year)
INSERT IGNORE INTO Carbon_Absorption_Rates (species, age_category, annual_co2_kg, source, effective_date, notes) VALUES
  ('Neem', 'Sapling', 10.00, 'Forest Survey of India & IPCC Tier-1 Agroforestry Allometric Estimate (0-2 yrs)', '2026-01-01', 'Baseline sapling establishment rate for Azadirachta indica'),
  ('Neem', 'Young', 18.00, 'Forest Survey of India & IPCC Tier-1 Agroforestry Allometric Estimate (2-5 yrs)', '2026-01-01', 'Active vegetative canopy expansion stage'),
  ('Neem', 'Mature', 22.00, 'ICRAF Tropical Urban Tree Carbon Sequestration Guidelines (5+ yrs)', '2026-01-01', 'Established semi-arid shade canopy rate'),
  ('Banyan', 'Sapling', 12.00, 'National Botanical Research Institute Urban Flora Benchmark (0-2 yrs)', '2026-01-01', 'Ficus benghalensis early establishment'),
  ('Banyan', 'Young', 22.00, 'National Botanical Research Institute Urban Flora Benchmark (2-5 yrs)', '2026-01-01', 'Rapid aerial root and crown expansion'),
  ('Banyan', 'Mature', 30.00, 'ICRAF Long-Lived Ficus Canopy Sequestration Estimate (5+ yrs)', '2026-01-01', 'High biomass heritage canopy rate'),
  ('Teak', 'Sapling', 10.00, 'IPCC GPG Land-Use Hardwood Plantation Benchmark (0-2 yrs)', '2026-01-01', 'Tectona grandis initial growth phase'),
  ('Teak', 'Young', 19.00, 'IPCC GPG Land-Use Hardwood Plantation Benchmark (2-5 yrs)', '2026-01-01', 'Juvenile hardwood stem accumulation'),
  ('Teak', 'Mature', 25.00, 'Forest Research Institute India Hardwood Mean Annual Increment (5+ yrs)', '2026-01-01', 'Dense timber sequestration rate'),
  ('Mango', 'Sapling', 8.50, 'ICAR Tropical Orchard Biomass Assessment (0-2 yrs)', '2026-01-01', 'Mangifera indica grafted sapling rate'),
  ('Mango', 'Young', 15.00, 'ICAR Tropical Orchard Biomass Assessment (2-5 yrs)', '2026-01-01', 'Pre-fruiting canopy development'),
  ('Mango', 'Mature', 20.00, 'FAO Agroforestry Fruit-Tree Carbon Reference (5+ yrs)', '2026-01-01', 'Mature fruiting orchard canopy'),
  ('Bamboo', 'Sapling', 14.00, 'INBAR Bamboo Carbon Sequestration Assessment (0-2 yrs)', '2026-01-01', 'Fast culm rhizome establishment'),
  ('Bamboo', 'Young', 26.00, 'INBAR Bamboo Carbon Sequestration Assessment (2-5 yrs)', '2026-01-01', 'High biomass clump expansion'),
  ('Bamboo', 'Mature', 35.00, 'INBAR Clump-Forming Bamboo Annual Biomass Estimate (5+ yrs)', '2026-01-01', 'Mature riparian bamboo cluster'),
  ('Arjun', 'Sapling', 10.50, 'Indian Council of Forestry Research Riparian Benchmark (0-2 yrs)', '2026-01-01', 'Terminalia arjuna sapling establishment'),
  ('Arjun', 'Young', 19.00, 'Indian Council of Forestry Research Riparian Benchmark (2-5 yrs)', '2026-01-01', 'Riverbank moisture-assisted growth'),
  ('Arjun', 'Mature', 24.00, 'ICFRE Native Riparian Tree Carbon Guideline (5+ yrs)', '2026-01-01', 'Mature riparian shade tree'),
  ('Pongamia', 'Sapling', 9.00, 'TERI Semi-Arid Afforestation Carbon Study (0-2 yrs)', '2026-01-01', 'Pongamia pinnata drought-hardy sapling'),
  ('Pongamia', 'Young', 16.00, 'TERI Semi-Arid Afforestation Carbon Study (2-5 yrs)', '2026-01-01', 'Nitrogen-fixing canopy expansion'),
  ('Pongamia', 'Mature', 21.00, 'TERI Bio-Energy & Agroforestry Sequestration Reference (5+ yrs)', '2026-01-01', 'Established hardy dryland canopy'),
  ('Default', 'Sapling', 10.00, 'IPCC Tier-1 Default Tropical/Subtropical Sapling Estimate (0-2 yrs)', '2026-01-01', 'Fallback rate for unlisted native species'),
  ('Default', 'Young', 16.00, 'IPCC Tier-1 Default Tropical/Subtropical Young Tree Estimate (2-5 yrs)', '2026-01-01', 'Fallback rate for unlisted native species'),
  ('Default', 'Mature', 21.00, 'IPCC Tier-1 Default Tropical/Subtropical Mature Tree Estimate (5+ yrs)', '2026-01-01', 'Fallback rate for unlisted native species');

-- Seed initial locations
INSERT IGNORE INTO locations (id, name, address, city, state, latitude, longitude, area_hectares, soil_type) VALUES
  (1, 'Cubbon Park, Bengaluru', 'Kasturba Road, Behind High Court, Sampangi Rama Nagar', 'Bengaluru', 'Karnataka', 12.976000, 77.592000, 4.50, 'Red Loam'),
  (2, 'Lalbagh, Bengaluru', 'Mavalli, Lalbagh Botanical Garden South Gate', 'Bengaluru', 'Karnataka', 12.951000, 77.585000, 3.20, 'Fertile Alluvial'),
  (3, 'Nagarhole Buffer, Mysuru', 'Hunsur-Nagarhole Forest Fringe Rd, Veeranahosahalli', 'Mysuru', 'Karnataka', 12.050000, 76.150000, 12.00, 'Forest Loam'),
  (4, 'Kaveri Riverbank, Srirangapatna', 'Paschima Vahini Riverfront, Kaveri Basin', 'Srirangapatna', 'Karnataka', 12.420000, 76.690000, 6.80, 'Riverine Silt'),
  (5, 'Doddaballapur Farms', 'NH-648 Agro-Forestry Corridor, Devanahalli Taluk', 'Doddaballapur', 'Karnataka', 13.290000, 77.540000, 5.10, 'Sandy Loam'),
  (6, 'Hosur Road Lake Edge', 'Singasandra Lake Restoration Belt, Ward 191', 'Bengaluru', 'Karnataka', 12.840000, 77.680000, 2.75, 'Clay Loam'),
  (7, 'Tumakuru Wasteland', 'Sira Road Greening Zone, Industrial Buffer', 'Tumakuru', 'Karnataka', 13.340000, 77.100000, 9.40, 'Laterite'),
  (8, 'Mangaluru Campus', 'Konaje University Eco Corridor, Mangaluru', 'Mangaluru', 'Karnataka', 12.910000, 74.860000, 2.10, 'Coastal Laterite');

-- Seed initial Plantation_Drives
INSERT IGNORE INTO Plantation_Drives (id, drive_code, title, description, drive_date, drive_time, location_id, location_name, latitude, longitude, target_trees, species, volunteer_capacity, instructions, image_url, status) VALUES
  (1, 'DRV-101', 'Cubbon Park Monsoon Canopy Drive', 'Native Neem and shade-tree restoration along pedestrian avenues in Cubbon Park.', '2024-07-14', '07:30', 1, 'Cubbon Park, Bengaluru', 12.976000, 77.592000, 1200, 'Neem', 60, 'Dig 45cm pits, mix 2kg compost, install bamboo tree guard, water 10L immediately.', '/src/assets/images/sapling_planting_drive_1797397339404.jpg', 'completed'),
  (2, 'DRV-102', 'Lalbagh Heritage Banyan Grove', 'Long-lived Ficus benghalensis heritage grove expansion near the south lake.', '2024-09-02', '08:00', 2, 'Lalbagh, Bengaluru', 12.951000, 77.585000, 300, 'Banyan', 35, 'Maintain 8m spacing between saplings for wide canopy growth.', '/src/assets/images/urban_forest_growth_1797397338884.jpg', 'completed'),
  (3, 'DRV-103', 'Kaveri Riverbank Bamboo Shield', 'Riparian Bamboo stabilization drive to prevent topsoil erosion.', '2025-08-11', '07:00', 4, 'Kaveri Riverbank, Srirangapatna', 12.420000, 76.690000, 1800, 'Bamboo', 80, 'Plant along contour lines 3m above high-water mark; tag each cluster with GPS.', '/src/assets/images/hero_plantation_canopy_1797397338166.jpg', 'completed'),
  (4, 'DRV-104', 'Kaveri Basin Winter Biodiversity Drive', 'Multi-species riverfront restoration with community volunteers.', '2027-01-24', '07:30', 4, 'Kaveri Riverbank, Srirangapatna', 12.420000, 76.690000, 1000, 'Neem, Arjun, Bamboo', 60, 'Bring reusable water bottles and gloves. Saplings and spades provided on site.', '/src/assets/images/hero_plantation_canopy_1797397338166.jpg', 'published'),
  (5, 'DRV-105', 'Bengaluru Urban Heat-Island Mitigation', 'Shaded avenue Neem & Arjun plantation along Hosur lake corridor.', '2027-02-14', '08:00', 6, 'Hosur Road Lake Edge', 12.840000, 77.680000, 800, 'Neem, Arjun', 45, 'Check soil moisture, mulch base with dry leaves, record exact GPS tag per tree.', '/src/assets/images/sapling_planting_drive_1797397339404.jpg', 'published');

-- Seed initial Trees
INSERT IGNORE INTO Trees (id, tree_uid, drive_id, tree_name, species, scientific_name, planting_date, location_name, plantation_spot, latitude, longitude, initial_condition, current_condition, photo_url, qr_code_url, public_passport_url, maintenance_notes) VALUES
  (1, 'GT360-T-1001', 1, 'Cubbon Neem #1', 'Neem', 'Azadirachta indica', '2024-07-14', 'Cubbon Park, Bengaluru', 'Cubbon Park, Bengaluru', 12.976120, 77.592150, 'Healthy', 'Healthy', '/src/assets/images/sapling_planting_drive_1797397339404.jpg', '/uploads/qr/GT360-T-1001.png', '/?tree=GT360-T-1001', 'Bamboo guard installed, 2kg compost mixed in pit.'),
  (2, 'GT360-T-1002', 2, 'Lalbagh Heritage Banyan #1', 'Banyan', 'Ficus benghalensis', '2024-09-02', 'Lalbagh, Bengaluru', 'Lalbagh, Bengaluru', 12.951110, 77.585240, 'Healthy', 'Healthy', '/src/assets/images/urban_forest_growth_1797397338884.jpg', '/uploads/qr/GT360-T-1002.png', '/?tree=GT360-T-1002', 'Tree guard intact, weekly drip irrigation active.'),
  (3, 'GT360-T-1003', 3, 'Kaveri Riparian Bamboo #1', 'Bamboo', 'Bambusoideae', '2025-08-11', 'Kaveri Riverbank, Srirangapatna', 'Kaveri Riverbank, Srirangapatna', 12.420300, 76.690180, 'Healthy', 'Needs Attention', '/src/assets/images/hero_plantation_canopy_1797397338166.jpg', '/uploads/qr/GT360-T-1003.png', '/?tree=GT360-T-1003', 'Contour line planting with dry leaf mulch.');

-- Seed initial Tree_Monitoring_Records
INSERT IGNORE INTO Tree_Monitoring_Records (id, tree_id, monitoring_date, tree_condition, photograph_url, observations, maintenance_notes, notes, latitude, longitude) VALUES
  (1, 1, '2025-01-15', 'Healthy', '/src/assets/images/sapling_planting_drive_1797397339404.jpg', 'Strong central stem, 1.8m height.', 'Drip irrigation line clear and active.', 'Strong central stem, 1.8m height, drip irrigation line clear.', 12.976120, 77.592150),
  (2, 2, '2025-02-10', 'Healthy', '/src/assets/images/urban_forest_growth_1797397338884.jpg', 'New aerial root shoots observed.', 'Tree guard intact; weeded base.', 'New aerial root shoots observed; tree guard intact.', 12.951110, 77.585240),
  (3, 3, '2026-01-20', 'Needs Attention', '/src/assets/images/hero_plantation_canopy_1797397338166.jpg', 'Dry topsoil near embankment.', 'Scheduled extra mulching and watering.', 'Dry topsoil near embankment; scheduled extra mulching and watering.', 12.420300, 76.690180);

-- Seed initial Tree_Photos
INSERT IGNORE INTO Tree_Photos (id, tree_id, monitoring_record_id, photo_url, caption) VALUES
  (1, 1, 1, '/src/assets/images/sapling_planting_drive_1797397339404.jpg', 'Neem sapling establishment at Cubbon Park'),
  (2, 2, 2, '/src/assets/images/urban_forest_growth_1797397338884.jpg', 'Thriving Banyan canopy at Lalbagh'),
  (3, 3, 3, '/src/assets/images/hero_plantation_canopy_1797397338166.jpg', 'Kaveri riverbank Bamboo planting corridor');

-- Seed initial plantation_records
INSERT IGNORE INTO plantation_records (id, record_code, drive_id, location_id, species, planted_date, trees_planted, healthy_count, unhealthy_count, dead_count, growth_stage, organization, notes) VALUES
  (1, 'TR-1001', 1, 1, 'Neem', '2024-07-14', 1200, 1040, 90, 70, 'Mature', 'Green Bengaluru Trust', 'Quarterly mulch and drip check completed.'),
  (2, 'TR-1002', 2, 2, 'Banyan', '2024-09-02', 300, 270, 20, 10, 'Mature', 'City Parks Dept', 'Protected with bamboo tree guards.'),
  (3, 'TR-1003', NULL, 3, 'Teak', '2025-06-20', 2500, 2050, 300, 150, 'Young', 'Forest Dept Karnataka', 'Strong post-monsoon establishment.'),
  (4, 'TR-1004', 3, 4, 'Bamboo', '2025-08-11', 1800, 1500, 200, 100, 'Young', 'River Care Collective', 'Rapid culm sprouting along bank.'),
  (5, 'TR-1005', NULL, 5, 'Mango', '2025-11-05', 900, 760, 90, 50, 'Sapling', 'Rural Farmers Co-op', 'Grafted native varieties irrigated weekly.'),
  (6, 'TR-1006', NULL, 6, 'Arjun', '2026-01-18', 650, 520, 80, 50, 'Sapling', 'Lake Revival Group', 'Riparian moisture supporting high survival.'),
  (7, 'TR-1007', NULL, 7, 'Pongamia', '2026-03-09', 2000, 1580, 260, 160, 'Sapling', 'Green India Mission', 'Hardiness well suited to dry laterite.'),
  (8, 'TR-1008', NULL, 8, 'Neem', '2026-05-22', 500, 445, 40, 15, 'Sapling', 'College Eco Club', 'Student volunteer watering roster active.');
