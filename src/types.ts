export interface User {
  id: number;
  npm: string;
  name: string;
  campus: string;
  role: 'ADMIN' | 'STUDENT';
  facePhotoUrl?: string | null;
  faceEnrolled?: boolean;
  faceEnrolledAt?: string | null;
}

export type TaskPlatform = 'INSTAGRAM' | 'YOUTUBE' | 'MIXED';

export interface Task {
  id: number;
  title: string;
  description: string;
  platform?: TaskPlatform;
  igPostUrl?: string;
  igPostUrls: string[];
  deadline?: string | null;
  isOpen: boolean;
  isClosed?: boolean;
  createdAt: string;
  _count?: {
    submissions: number;
  };
}

export interface Submission {
  id: number;
  taskId: number;
  studentId: number;
  proofUrls: string[];
  facePhotoUrl?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  locationName?: string | null;
  accuracy?: number | null;
  status: string;
  createdAt: string;
}

export interface StudentTask extends Task {
  hasUploaded: boolean;
  submission: Submission | null;
}

export interface Notification {
  id: number;
  userId: number;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface ReportItem {
  id: number;
  npm: string;
  name: string;
  campus: string;
  facePhotoUrl?: string | null;
  faceEnrolled?: boolean;
  hasUploaded: boolean;
  uploadedCount: number;
  totalLinks: number;
  proofUrls: string[];
  submissionFacePhotoUrl?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  locationName?: string | null;
  accuracy?: number | null;
  submittedAt: string | null;
}

export interface StudentRecord {
  id: number;
  npm: string;
  name: string;
  campus: string;
  facePhotoUrl?: string | null;
  faceEnrolled?: boolean;
  faceEnrolledAt?: string | null;
  createdAt: string;
}
