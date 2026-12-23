export type TeacherUser = {
  uid: string;
  email: string;
  displayName: string;
};

export type TeacherRecord = {
  email: string;
  addedBy: string;
  addedAt: string | null;
};

export type AccessRequestRecord = {
  uid: string;
  email: string;
  displayName: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string | null;
};

export type AccessRequestResult = {
  status: 'pending' | 'already_allowed';
  adminEmail: string;
};
