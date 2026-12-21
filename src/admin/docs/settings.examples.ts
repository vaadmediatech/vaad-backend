import { ADMIN_SECTIONS, AdminSectionEnum } from '../enum/admin-access.enum';

const MEMBER_ID = '6b2c1f0a9e1d4a3b2c1d0e21';

/** Every section with MANAGE, as Super Admins have. */
const fullAccess = Object.values(AdminSectionEnum).map((section) => ({
  section,
  label: ADMIN_SECTIONS[section].label,
  access: 'MANAGE',
}));
const ROLE_ID = '6b2c0a1f9e1d4a3b2c1d0e11';

export const permissionsExample = [
  { section: 'BOARDS', label: 'Boards', access: 'MANAGE' },
  { section: 'BOOKINGS_ORDERS', label: 'Bookings & Orders', access: 'MANAGE' },
  { section: 'CUSTOMERS', label: 'Customers', access: 'VIEW' },
];

export const roleExample = {
  roleId: ROLE_ID,
  name: 'Operations',
  description: 'Runs boards and bookings day to day',
  builtIn: false,
  permissions: permissionsExample,
  memberCount: 2,
  createdAt: '2026-10-01T09:00:00.000Z',
  updatedAt: '2026-10-01T09:00:00.000Z',
};

export const superAdminRoleExample = {
  roleId: 'super-admin',
  name: 'Super Admin',
  description: 'Every section, and managing Super Admins',
  builtIn: true,
  permissions: fullAccess,
  memberCount: 1,
  createdAt: null,
  updatedAt: null,
};

export const roleListExample = {
  count: 1,
  roles: [superAdminRoleExample, roleExample],
};

export const emptyRoleListExample = {
  count: 0,
  roles: [superAdminRoleExample],
};

export const roleSectionsExample = {
  sections: Object.values(AdminSectionEnum).map((value) => ({
    value,
    ...ADMIN_SECTIONS[value],
  })),
  accessLevels: [
    { value: 'VIEW', label: 'View only' },
    { value: 'MANAGE', label: 'View and manage' },
  ],
};

export const teamStatsExample = {
  totalTeamMembers: 1,
  activeMembers: 1,
  pendingInvitations: 2,
};

export const teamListExample = {
  count: 3,
  limit: 10,
  totalPages: 1,
  currentPage: 1,
  nextPage: null,
  foundItems: [
    {
      memberId: '6b2c1f0a9e1d4a3b2c1d0e20',
      name: 'John Doe',
      email: 'john@company.com',
      role: { roleId: 'super-admin', name: 'Super Admin' },
      status: 'ACTIVE',
    },
    {
      memberId: MEMBER_ID,
      name: 'David Okafor',
      email: 'david@company.com',
      role: { roleId: '6b2c0a1f9e1d4a3b2c1d0e12', name: 'Finance' },
      status: 'PENDING',
    },
  ],
};

export const memberExample = {
  memberId: MEMBER_ID,
  name: 'Esther Johnson',
  firstName: 'Esther',
  lastName: 'Johnson',
  initials: 'EJ',
  email: 'esther@company.com',
  role: { roleId: ROLE_ID, name: 'Operations' },
  permissions: permissionsExample,
  status: 'ACTIVE',
  dateAdded: '2026-10-01T09:00:00.000Z',
  joinedAt: '2026-10-01T10:15:00.000Z',
  lastActive: '2026-10-01T16:56:00.000Z',
  deactivation: null,
};

export const deactivatedMemberExample = {
  ...memberExample,
  status: 'DEACTIVATED',
  deactivation: {
    reason: 'LEFT_ORGANIZATION',
    label: 'Team member left organization',
    note: null,
    at: '2026-12-21T09:00:00.000Z',
  },
};

export const inviteExample = {
  member: {
    ...memberExample,
    name: 'John Shawn',
    firstName: 'John',
    lastName: 'Shawn',
    initials: 'JS',
    email: 'johnshawn@company.com',
    status: 'PENDING',
    joinedAt: null,
    lastActive: null,
  },
  invitationSentTo: 'johnshawn@company.com',
  expiresAt: '2026-12-28T09:00:00.000Z',
};

export const activityLogExample = {
  count: 2,
  limit: 10,
  totalPages: 1,
  nextPage: null,
  currentPage: 1,
  foundItems: [
    {
      id: '6b2d0a1f9e1d4a3b2c1d0f01',
      type: 'BOOKING_CONFIRMED',
      activity: 'Booking confirmed',
      details: 'Acme Advertising - BK-001284',
      status: 'CONFIRMED',
      entityType: 'Booking',
      entityId: '6b2d0a1f9e1d4a3b2c1d0f02',
      createdAt: '2026-02-28T09:00:00.000Z',
    },
    {
      id: '6b2d0a1f9e1d4a3b2c1d0f03',
      type: 'TEAM_MEMBER_INVITED',
      activity: 'Team member invited',
      details:
        'Invitation sent to amara@company.com - Operations - by Esther Johnson',
      status: 'PENDING',
      entityType: 'Admin',
      entityId: '6b2d0a1f9e1d4a3b2c1d0f04',
      createdAt: '2026-02-28T09:00:00.000Z',
    },
  ],
};

export const emptyActivityLogExample = {
  count: 0,
  limit: 10,
  totalPages: 0,
  nextPage: null,
  currentPage: 1,
  foundItems: [],
};

export const deactivationReasonsExample = [
  {
    value: 'LEFT_ORGANIZATION',
    label: 'Team member left organization',
    needsNote: false,
  },
  {
    value: 'ROLE_OR_ACCESS_CHANGE',
    label: 'Role or access change',
    needsNote: false,
  },
  { value: 'SECURITY_CONCERN', label: 'Security concern', needsNote: false },
  { value: 'CUSTOM', label: 'Custom', needsNote: true },
];

export const profileExample = {
  adminId: '6b2c1f0a9e1d4a3b2c1d0e20',
  userId: '1D0E-20',
  firstName: 'John',
  lastName: 'Doe',
  email: 'john@company.com',
  phoneNumber: '+2349085678333',
  bio: null,
  avatarUrl:
    'https://vaad-dev-uploads.s3.eu-west-1.amazonaws.com/images/2f1c9a4e-avatar.jpg',
  avatar:
    'https://vaad-dev-uploads.s3.eu-west-1.amazonaws.com/images/2f1c9a4e-avatar.jpg?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=<credential>&X-Amz-Expires=3600&X-Amz-Signature=<signature>',
  superAdmin: true,
  role: { roleId: 'super-admin', name: 'Super Admin' },
  permissions: fullAccess.map(({ section, access }) => ({ section, access })),
  status: 'ACTIVE',
  lastActive: '2026-12-21T08:00:00.000Z',
};

export const invitationExample = {
  email: 'johnshawn@company.com',
  firstName: 'John',
  lastName: 'Shawn',
  role: { roleId: ROLE_ID, name: 'Operations' },
  expiresAt: '2026-12-28T09:00:00.000Z',
};
