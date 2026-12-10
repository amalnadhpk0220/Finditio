export type UserRole = 'user' | 'student' | 'admin';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  created_at: string;
}

export interface AiAttributes {
  category: string;
  colors: string[];
  features: string[];
  brand: string | null;
  material: string | null;
  condition: string | null;
  text_visible: string[];
  summary: string;
  confidence: number | null;
}

export type ReportType = 'lost' | 'found';
export type ReportStatus = 'open' | 'matched' | 'claimed' | 'recovered';

export interface Report {
  id: string;
  user_id: string;
  reporter_name?: string;
  type: ReportType;
  item_name: string;
  category: string;
  description: string;
  image_path: string;
  location: string;
  event_time: string;
  latitude?: number;
  longitude?: number;
  ai_attributes: AiAttributes | null;
  status: ReportStatus;
  created_at: string;
}

export interface ReportSecret {
  id: string;
  report_id: string;
  owner_id: string;
  secret_details: string;
}

export interface MatchBreakdown {
  weights: {
    attributes: number;
    description: number;
    location: number;
    time: number;
  };
  attributes: {
    score: number;
    detail: {
      category: number | null;
      colors: number | null;
      features: number | null;
    };
  };
  description: { score: number | null };
  location: { score: number | null };
  time: { score: number | null; hours_found_after_lost: number | null };
  missing_data: string[];
  explained_by?: string;
}

export type MatchStatus = 'pending' | 'claim_submitted' | 'recovered' | 'dismissed';

export interface Match {
  id: string;
  lost_report_id: string;
  found_report_id: string;
  score: number;
  explanation: string;
  breakdown: MatchBreakdown;
  questions: string[];
  status: MatchStatus;
  created_at: string;
}

export interface EnrichedMatch extends Match {
  lost_report: Report;
  found_report: Report;
  claim?: Claim | null;
}

export interface ClaimReview {
  status: 'reviewed' | 'unavailable';
  consistent: boolean | null;
  flags: string[];
  summary: string;
}

export type ClaimStatus = 'pending' | 'pending_review' | 'approved' | 'rejected';

export interface Claim {
  id: string;
  match_id: string;
  claimant_id: string;
  claimant_name?: string;
  claimant_email?: string;
  questions: string[];
  answers: string[];
  ai_review: ClaimReview;
  status: ClaimStatus;
  admin_note?: string;
  reviewed_by?: string;
  created_at: string;
  updated_at?: string;
}

export type NotificationType = 'match_found' | 'match' | 'claim_submitted' | 'claim' | 'recovery_confirmed' | 'recovery' | 'claim_rejected';

export interface Notification {
  id: string;
  user_id: string;
  message: string;
  type: NotificationType;
  related_match_id?: string;
  is_read: boolean;
  created_at: string;
}

export type AgentName =
  | 'Central Orchestrator'
  | 'Image Detective'
  | 'Matching Detective'
  | 'Verification Detective'
  | 'Notification Detective';

export interface AgentActivityEvent {
  id: string;
  agent: AgentName;
  action: string;
  detail: string;
  status: 'completed' | 'warning' | 'error';
  created_at: string;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    request_id?: string;
  };
}
