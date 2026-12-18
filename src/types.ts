export type Role = 'admin' | 'volunteer';

export type TreeCondition = 'Healthy' | 'Needs Attention' | 'Not Surviving';

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  phone?: string | null;
  organization?: string | null;
  status?: 'active' | 'suspended';
  created_at?: string;
}

export interface PublicConfig {
  adminClaimed: boolean;
  bootstrapRequired: boolean;
  googleClientId: string;
  driveConfigured: boolean;
  googleMapsApiKey: string;
  dbClient: 'mysql' | 'sqlite';
}

export interface LocationSite {
  id: number;
  name: string;
  address: string;
  city: string;
  state: string;
  latitude: number;
  longitude: number;
  area_hectares: number;
  soil_type: string;
  drive_count?: number;
  total_trees?: number;
}

export interface PlantationDrive {
  id: number;
  drive_code: string;
  title: string;
  description: string;
  drive_date: string;
  drive_time: string;
  location_id: number | null;
  location_name: string;
  latitude: number;
  longitude: number;
  target_trees: number;
  species: string;
  volunteer_capacity: number;
  instructions: string;
  image_url: string | null;
  status: 'draft' | 'published' | 'cancelled' | 'completed';
  volunteer_count: number;
  available_slots: number;
  trees_registered: number;
  trees_monitored: number;
  joined: boolean;
  created_at?: string;
}

export type AgeCategory = 'Sapling' | 'Young' | 'Mature';

export interface TreeRecord {
  id: number;
  tree_id?: number;
  tree_uid: string;
  drive_id: number;
  drive_title: string;
  drive_code: string;
  drive_status: string;
  volunteer_id: number | null;
  added_by_name: string | null;
  added_by_email: string | null;
  tree_name: string;
  species: string;
  scientific_name: string | null;
  planting_date: string;
  location_name: string;
  plantation_spot?: string | null;
  latitude: number;
  longitude: number;
  initial_condition?: TreeCondition;
  current_condition: TreeCondition;
  age_category?: AgeCategory;
  photo_url?: string | null;
  qr_code_url?: string | null;
  public_passport_url?: string | null;
  maintenance_notes?: string | null;
  monitoring_count: number;
  last_monitored_date: string | null;
  latest_notes: string | null;
  latest_maintenance_notes?: string | null;
  last_updated_by_name: string | null;
  latest_photo_url: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface RegisterTreeResponse {
  success?: boolean;
  message?: string;
  tree_id?: number;
  tree_uid?: string;
  tree_name?: string;
  species?: string;
  scientific_name?: string | null;
  drive_id?: number;
  volunteer_id?: number | null;
  planting_date?: string;
  latitude?: number;
  longitude?: number;
  plantation_spot?: string | null;
  initial_condition?: TreeCondition;
  photo_url?: string | null;
  qr_code_url?: string | null;
  public_passport_url?: string | null;
  created_at?: string;
  tree?: TreeRecord;
}

export interface TreeMonitoringRecord {
  id: number;
  tree_id: number;
  volunteer_id: number | null;
  volunteer_name: string | null;
  volunteer_email?: string | null;
  monitoring_date: string;
  tree_condition: TreeCondition;
  photograph_url?: string | null;
  observations?: string | null;
  maintenance_notes?: string | null;
  notes: string;
  latitude: number | null;
  longitude: number | null;
  created_at: string;
}

export interface SurvivalReport {
  id: number;
  drive_id: number;
  drive_title: string;
  drive_code: string;
  location_name: string;
  volunteer_id: number;
  volunteer_name: string;
  volunteer_email?: string | null;
  total_trees_planted: number;
  total_trees_alive: number;
  total_trees_dead: number;
  total_trees_needing_attention: number;
  unclassified_trees: number;
  monitoring_date: string;
  notes: string | null;
  photo_url: string | null;
  created_at: string;
}

export interface MonitoringDriveStat {
  drive_id: number;
  drive_code: string;
  drive_title: string;
  location_name: string;
  drive_date: string;
  status: string;
  tagged_trees: number;
  total_trees_monitoring: number;
  total_trees_planted: number;
  total_trees_alive: number;
  total_trees_dead: number;
  trees_needing_attention: number;
  unclassified_trees: number;
  last_survival_date: string | null;
  last_survival_by: string | null;
  survival_updates_count: number;
}

export interface MonitoringStatGroup {
  totalTreesMonitoring: number;
  totalTreesPlanted: number;
  totalTreesAlive: number;
  totalTreesDead: number;
  treesNeedingAttention: number;
  unclassifiedTrees: number;
  taggedTreesCount: number;
  survivalReportsCount: number;
  driveBreakdown: MonitoringDriveStat[];
}

export interface MonitoringSummary {
  overall: MonitoringStatGroup;
  joinedDrives: MonitoringStatGroup;
  mine: MonitoringStatGroup;
  totalVolunteersMonitoring: number;
  volunteers: Array<{ id: number; name: string; email: string }>;
}

export interface TreePhoto {
  id: number;
  tree_id: number;
  monitoring_record_id: number | null;
  uploaded_by: number | null;
  uploader_name: string | null;
  photo_url: string;
  caption: string | null;
  created_at: string;
}

export interface PlantationRecord {
  id: number;
  record_code: string;
  drive_id: number | null;
  drive_title?: string | null;
  location_id: number;
  location_name: string;
  location_address: string;
  latitude: number;
  longitude: number;
  species: string;
  planted_date: string;
  trees_planted: number;
  healthy_count: number;
  unhealthy_count: number;
  dead_count: number;
  growth_stage: 'Sapling' | 'Young' | 'Mature';
  organization: string;
  notes?: string;
  co2_kg: number;
  survival_pct: number;
}

export interface PhotoItem {
  id: number;
  drive_id: number | null;
  location_id: number | null;
  file_url: string;
  caption: string;
  latitude: number | null;
  longitude: number | null;
  uploader_name: string | null;
  drive_title: string | null;
  location_name: string | null;
  created_at: string;
}

export interface FeedbackItem {
  id: number;
  drive_id: number;
  user_id: number;
  user_name: string;
  drive_title: string;
  rating: number;
  comment: string;
  created_at: string;
}

export interface DriveProgressItem {
  id: number;
  drive_code: string;
  title: string;
  status: string;
  drive_date: string;
  location_name: string;
  target_trees: number;
  trees_registered: number;
  trees_monitored: number;
  healthy_trees: number;
  attention_trees: number;
  not_surviving_trees: number;
  volunteer_count: number;
  volunteer_capacity: number;
}

export interface DashboardData {
  stats: {
    totalTreesPlanted: number;
    totalSurviving: number;
    survivalRate: number;
    estimatedCo2Kg: number;
    totalVolunteers: number;
    totalRegisteredVolunteers: number;
    totalVolunteersMonitoring?: number;
    totalLocations: number;
    totalDrives: number;
    activeDrives: number;
    completedDrives: number;
    totalTreesRegistered: number;
    totalTreesMonitored: number;
    treesHealthy: number;
    treesNeedsAttention: number;
    treesNotSurviving: number;
  };
  healthBreakdown: { healthy: number; unhealthy: number; dead: number };
  driveProgress: DriveProgressItem[];
  monthlyPlantations: Array<{ month: string; trees: number }>;
  yearlyCarbon: Array<{ year: string; co2Kg: number }>;
  speciesBreakdown: Array<{ species: string; trees: number }>;
  survivalBySite: Array<{ location: string; planted: number; surviving: number; rate: number }>;
}

export interface SavedReport {
  id: number;
  report_code: string;
  title: string;
  drive_id: number | null;
  drive_title: string | null;
  location_id: number | null;
  location_name: string | null;
  generated_by_name: string | null;
  date_from: string | null;
  date_to: string | null;
  total_trees: number;
  survival_rate: number;
  co2_kg: number;
  format: string;
  drive_file_id: string | null;
  drive_folder_id: string | null;
  drive_web_link: string | null;
  created_at: string;
}

export interface ReportData {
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
  records: Array<any>;
  drives: Array<any>;
  savedReports: SavedReport[];
}

export const SPECIES_RATES: Record<string, { rateKg: number; scientific: string }> = {
  Neem: { rateKg: 22, scientific: 'Azadirachta indica' },
  Banyan: { rateKg: 30, scientific: 'Ficus benghalensis' },
  Teak: { rateKg: 25, scientific: 'Tectona grandis' },
  Mango: { rateKg: 20, scientific: 'Mangifera indica' },
  Bamboo: { rateKg: 35, scientific: 'Bambusoideae' },
  Arjun: { rateKg: 24, scientific: 'Terminalia arjuna' },
  Pongamia: { rateKg: 21, scientific: 'Pongamia pinnata' },
};

export interface CarbonAbsorptionRate {
  id: number;
  species: string;
  age_category: AgeCategory;
  annual_co2_kg: number;
  source: string;
  effective_date: string;
  notes?: string | null;
  updated_by?: number | null;
  updated_by_name?: string | null;
}

export interface CarbonDriveBreakdown {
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
}

export interface CarbonSpeciesBreakdown {
  species: string;
  age_category: AgeCategory;
  total_planted: number;
  alive_trees: number;
  needs_attention_trees: number;
  not_surviving_trees: number;
  annual_co2_kg_rate: number;
  estimated_annual_co2_kg: number;
  estimated_annual_co2_tonnes: number;
  source: string;
}

export interface CarbonHistoryPoint {
  id: number;
  trigger_event: string;
  tree_id: number | null;
  drive_id: number | null;
  total_trees_planted: number;
  alive_trees_count: number;
  needs_attention_count: number;
  not_surviving_count: number;
  unverified_trees_count: number;
  estimated_annual_co2_kg: number;
  estimated_annual_co2_tonnes: number;
  recorded_by: number | null;
  recorded_by_name?: string | null;
  calculation_date: string;
  notes?: string | null;
}

export interface OrganisationCarbonSummary {
  organisations: Array<{
    organization: string;
    totalTreesPlanted: number;
    aliveTrees: number;
    needsAttentionTrees: number;
    notSurvivingTrees: number;
    estimatedAnnualCo2Kg: number;
    estimatedAnnualCo2Tonnes: number;
  }>;
  myOrganisation: {
    organization: string;
    totalTreesPlanted: number;
    totalUniqueTreesMonitored: number;
    aliveTrees: number;
    needsAttentionTrees: number;
    notSurvivingTrees: number;
    estimatedAnnualCo2Kg: number;
    estimatedAnnualCo2Tonnes: number;
    byDrive: Array<{
      drive_id: number;
      drive_code: string;
      drive_title: string;
      location_name: string;
      total_planted: number;
      alive_trees: number;
      needs_attention_trees: number;
      not_surviving_trees: number;
      estimated_annual_co2_kg: number;
    }>;
    progressReport: Array<{
      tree_id: number;
      tree_uid: string;
      tree_name: string;
      species: string;
      age_category: AgeCategory;
      drive_title: string;
      latest_verified_condition: string;
      latest_monitoring_date: string | null;
      estimated_annual_co2_kg: number;
    }>;
  } | null;
}

export interface VolunteerCarbonContribution {
  volunteer_id: number;
  volunteer_name: string;
  organization: string;
  trees_planted: number;
  alive_trees: number;
  needs_attention_trees: number;
  not_surviving_trees: number;
  estimated_annual_co2_kg: number;
  estimated_annual_co2_tonnes: number;
}

export interface MyCarbonContribution {
  treesPlanted: number;
  aliveTrees: number;
  needsAttentionTrees: number;
  notSurvivingTrees: number;
  estimatedAnnualCo2Kg: number;
  estimatedAnnualCo2Tonnes: number;
}

export interface NotificationItem {
  id: string;
  category: 'drive' | 'monitoring' | 'survival' | 'carbon' | 'volunteer';
  title: string;
  message: string;
  timestamp: string;
  tab: string;
  severity: 'info' | 'success' | 'warning';
}

export interface CarbonSummaryData {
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
  byDrive: CarbonDriveBreakdown[];
  bySpecies: CarbonSpeciesBreakdown[];
  byVolunteer?: VolunteerCarbonContribution[];
  myContribution?: MyCarbonContribution | null;
  rates: CarbonAbsorptionRate[];
  history: CarbonHistoryPoint[];
  organisationSummary: OrganisationCarbonSummary;
}
