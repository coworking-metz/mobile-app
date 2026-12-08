import dayjs from 'dayjs';
import { HTTP } from '@/services/http';

export type ApiLocation = 'poulailler' | 'pti-poulailler' | 'racine' | 'cantina';

export const LAST_SEEN_DELAY_UNTIL_LEAVING_IN_MIN = 3; // Since when a member is considered leaving (in minutes)
export const LAST_SEEN_DELAY_UNTIL_NON_ATTENDING_IN_MIN = 10; // Since when a member is considered non-attending (in minutes)

export interface ApiMemberProfileSubscription {
  aboEnd: string;
  aboStart: string;
  current: boolean;
  purchaseDate: string;
}

export interface ApiMemberProfile {
  _id: string;
  wpUserId: number;
  picture?: string;
  thumbnail?: string;
  polaroid?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  birthDate?: string;
  created: string;
  lastSeen?: string;
  location?: ApiLocation;
  totalActivity: number;
  activity: number; // in the last 6 months
  activeUser: boolean; // whether member has earned at least 20 days of activity in the last 6 months
  trustedUser: boolean; // whether member has earned at least 10 days of activity
  balance: number;
  membershipOk?: boolean;
  lastMembership?: number;
  abos: ApiMemberProfileSubscription[] /* deprecated */;
  attending: boolean;
  hasActiveSubscription: boolean;
}

export const getCurrentMembers = async (): Promise<ApiMemberProfile[]> => {
  return HTTP.get('/api/current-members').then(({ data }) =>
    data.sort((a: ApiMemberProfile, b: ApiMemberProfile) => dayjs(a.lastSeen).diff(b.lastSeen)),
  );
};

export const getMemberProfile = async (memberId: string | number): Promise<ApiMemberProfile> => {
  return HTTP.get(`/api/members/${memberId}`).then(({ data }) => data);
};

export type AttendanceType = 'subscription' | 'ticket';

export interface AttendanceCoverage {
  subscriptions?: ApiMemberSubscription[];
  tickets?: {
    count: number;
    amount: number;
  };
  debt?: {
    value: number;
    amount: number;
  };
}

export type ApiMemberActivity = {
  date: string;
  value: number;
  type: AttendanceType;
  coverage?: AttendanceCoverage;
};

export const getMemberActivity = async (
  memberId: string | number,
): Promise<ApiMemberActivity[]> => {
  return HTTP.get(`/api/members/${memberId}/activity`).then(
    ({ data }) => [...data].sort((a, b) => dayjs(a.date).diff(b.date)), // sort by date
  );
};

export interface ApiMemberSubscription {
  _id: string;
  started: string;
  ended: string;
  purchased: string;
  amount: number;
  orderReference?: string;
  current: boolean;
  activityCount: number; // days attended
  attendanceCount: number; // number of attendances
  savingsOverTickets: number; // amount saved over buying tickets
}

export const getMemberSubscriptions = async (
  memberId: string,
): Promise<ApiMemberSubscription[]> => {
  return HTTP.get(`/api/members/${memberId}/subscriptions`).then(
    ({ data }: { data: Omit<ApiMemberSubscription, 'current'>[] }) => {
      const sortedSubscriptions = data.sort((a, b) => dayjs(b.started).diff(a.started));
      return sortedSubscriptions.map((s) => ({
        ...s,
        current: dayjs().isBetween(s.started, s.ended),
      }));
    },
  );
};

export interface ApiMemberTicket {
  _id: string;
  purchased: string;
  amount: number;
  count: number;
  orderReference?: string;
}

export const getMemberTickets = async (memberId: string): Promise<ApiMemberTicket[]> => {
  return HTTP.get(`/api/members/${memberId}/tickets`).then(({ data }) => data);
};

export interface ApiMemberMembership {
  _id: string;
  membershipStart: string;
  membershipEnd: string;
  purchased: string;
  amount: number;
}

export const getMemberMemberships = async (memberId: string): Promise<ApiMemberMembership[]> => {
  return HTTP.get(`/api/members/${memberId}/memberships`).then(({ data }) => data);
};

// https://vincent-van-git.netlify.app/
/* eslint-disable prettier/prettier */
const HELLO_ACTIVITY_MATRIX = [
  1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, // h
  0, 0, 0, 0, 0, 0, 0, // blank line
  0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 1, // e
  0, 0, 0, 0, 0, 0, 0, // blank line
  1, 1, 1, 1, 1, 1, 1, // l
  0, 0, 0, 0, 0, 0, 0, // blank line
  1, 1, 1, 1, 1, 1, 1, // l
  0, 0, 0, 0, 0, 0, 0, // blank line
  0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, // o
];
/* eslint-enable prettier/prettier */
const helloStartDate = dayjs().day(0).subtract(HELLO_ACTIVITY_MATRIX.length, 'day');

export const getHelloActivity = () =>
  HELLO_ACTIVITY_MATRIX.map(
    (value, index) =>
      ({
        date: helloStartDate.add(index - 1, 'days').format('YYYY-MM-DD'),
        value: value ? (Math.random() > 0.5 ? 1 : 0.5) : 0,
        type: 'subscription',
      }) as ApiMemberActivity,
  );

export const isMembershipNonCompliant = (member: ApiMemberProfile) => {
  return Boolean(
    member.membershipOk === false &&
    member.lastSeen &&
    dayjs(member.lastSeen).isSame(dayjs(), 'year') &&
    (!member.lastMembership ||
      dayjs(member.lastSeen).isAfter(dayjs().year(member.lastMembership).endOf('year'), 'year')),
  );
};

export const isMemberBalanceInsufficient = (member: ApiMemberProfile) => {
  const isAttendingWithoutSufficientBalance =
    member.attending && member.balance === 0 && member.hasActiveSubscription === false;
  return member.balance < 0 || isAttendingWithoutSufficientBalance;
};

export enum DeviceType {
  COMPUTER = 'COMPUTER',
  MOBILE = 'MOBILE',
  WEARABLE = 'WEARABLE',
  UNKNOWN = 'UNKNOWN',
}

export interface ApiMemberDevice {
  _id: string;
  name?: string;
  macAddress: string;
  location?: ApiLocation;
  heartbeat?: string;
  attending?: boolean;
  type?: DeviceType;
}

export const getMemberDevices = async (memberId: string): Promise<ApiMemberDevice[]> => {
  return HTTP.get(`/api/members/${memberId}/devices`).then(({ data }) => data);
};

export const getMemberDevice = async (
  memberId: string,
  deviceId: string,
): Promise<ApiMemberDevice> => {
  return HTTP.get(`/api/members/${memberId}/devices/${deviceId}`).then(({ data }) => data);
};

export const addMemberDevice = async (
  memberId: string,
  device: Omit<ApiMemberDevice, '_id'>,
): Promise<ApiMemberDevice> => {
  return HTTP.post(`/api/members/${memberId}/devices`, device).then(({ data }) => data);
};

export const updateMemberDevice = async (
  memberId: string,
  deviceId: string,
  device: ApiMemberDevice,
): Promise<ApiMemberDevice> => {
  return HTTP.put(`/api/members/${memberId}/devices/${deviceId}`, device).then(({ data }) => data);
};

export const deleteMemberDevice = async (memberId: string, deviceId: string): Promise<void> => {
  return HTTP.delete(`/api/members/${memberId}/devices/${deviceId}`).then(({ data }) => data);
};

export enum ApiMessageType {
  USER_GENERATED = 'USER_GENERATED',
}

export interface ApiMessage {
  _id: string;
  title?: string;
  body: string;
  published: string;
  type: ApiMessageType;
  delivered?: string;
  read?: string;
  archived?: string;
  author?: {
    firstName?: string;
    lastName?: string;
    wpUserId?: number;
    thumbnail?: string;
  };
}

export const getMemberMessages = async (memberId: string): Promise<ApiMessage[]> => {
  return HTTP.get(`/api/members/${memberId}/messages`).then(({ data }) => data);
};

export const getMemberMessage = async (
  memberId: string,
  messageId: string,
): Promise<ApiMessage> => {
  return HTTP.get(`/api/members/${memberId}/messages/${messageId}`).then(({ data }) => data);
};

export const archiveMemberMessage = async (
  memberId: string,
  messageId: string,
): Promise<ApiMessage> => {
  return HTTP.put(`/api/members/${memberId}/messages/${messageId}/archive`).then(
    ({ data }) => data,
  );
};

export const restoreMemberMessage = async (
  memberId: string,
  messageId: string,
): Promise<ApiMessage> => {
  return HTTP.put(`/api/members/${memberId}/messages/${messageId}/unarchive`).then(
    ({ data }) => data,
  );
};

export interface ApiAnalyticsPeriod {
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
}

export type ApiAnalyticsGranularity = 'week' | 'month' | 'year';

type ApiAttendanceCount = {
  days: number; // time on site, a half day counts for 0.5
  visits: number; // distinct presence dates
};

type ApiOrdersCount = {
  amount: number;
  count: number; // orders
  quantity: number; // items bought: a tickets order holds several tickets
};

type ApiOrdersBucket = ApiOrdersCount & {
  tickets: ApiOrdersCount;
  subscriptions: ApiOrdersCount;
};

type ApiContributionBucket = {
  amount: number;
  tickets: { count: number; amount: number };
  subscriptions: { days: number; amount: number; attended: number }; // attended: time on site meanwhile
};

export interface ApiMemberAttendanceAnalytics extends ApiAnalyticsPeriod, ApiAttendanceCount {
  byWeek: (ApiAttendanceCount & { week: string })[]; // YYYY-Www
  byMonth: (ApiAttendanceCount & { month: string })[]; // YYYY-MM
  byYear: (ApiAttendanceCount & { year: string })[]; // YYYY
  byWeekday: (ApiAttendanceCount & { weekday: number })[]; // 0 = Sunday ... 6 = Saturday
}

export interface ApiMemberUsageAnalytics extends ApiAnalyticsPeriod {
  orders: ApiOrdersBucket & {
    byWeek: (ApiOrdersBucket & { week: string })[];
    byMonth: (ApiOrdersBucket & { month: string })[];
    byYear: (ApiOrdersBucket & { year: string })[];
  };
  // what the usage was worth: subscription days (even when absent) and tickets consumed
  contribution: ApiContributionBucket & {
    byWeek: (ApiContributionBucket & { week: string })[];
    byMonth: (ApiContributionBucket & { month: string })[];
    byYear: (ApiContributionBucket & { year: string })[];
  };
  days: number;
  averageContributionPerDay: number | null;
  receivedValue: number;
  comparison: {
    allTickets: { amount: number; tickets: number };
    allSubscriptions: { amount: number; subscriptions: number };
  };
}

export const getMemberAttendanceAnalytics = async (
  memberId: string,
  period: ApiAnalyticsPeriod,
): Promise<ApiMemberAttendanceAnalytics> => {
  return HTTP.get(`/api/members/${memberId}/analytics/attendance`, { params: period }).then(
    ({ data }) => data,
  );
};

export const getMemberUsageAnalytics = async (
  memberId: string,
  period: ApiAnalyticsPeriod,
): Promise<ApiMemberUsageAnalytics> => {
  return HTTP.get(`/api/members/${memberId}/analytics/usage`, { params: period }).then(
    ({ data }) => data,
  );
};
