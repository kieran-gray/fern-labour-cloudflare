export interface LabourStatus {
  labour_id: string;
  mother_id: string;
  mother_name: string;
  current_phase: string;
  labour_name: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  do_cleaned_up_at: string | null;
}

export interface EngagedLabour {
  labour_id: string;
  labour_name: string | null;
  current_phase: string;
  mother_id: string;
  mother_name: string;
  mother_email: string | null;
  contraction_count: number;
  labour_update_count: number;
  created_at: string;
}

export interface LabourActivityPage {
  data: EngagedLabour[];
  scanned: number;
  failed_labour_ids: string[];
  next_cursor: string | null;
  has_more: boolean;
}

export interface EngagedMother {
  mother_id: string;
  mother_name: string;
  mother_email: string | null;
  labour_count: number;
  contraction_count: number;
  labour_update_count: number;
}
