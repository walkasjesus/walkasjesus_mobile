import { parseStep } from './catalog.ts';
import type { Language, Step } from './catalog';

export type Group = {
  id: number;
  name: string;
  city: string;
  language: string;
  description: string;
  audience: string;
  participant_count: string;
  goal: string;
  favorite_step: number | null;
  meeting_time: string;
  meeting_frequency: number | null;
  meeting_day: number | null;
  meeting_period: '' | 'morning' | 'afternoon' | 'evening';
  discoverable: boolean;
  open_for_members: boolean;
  created_at: string;
};
export type Member = { id: number; leader: boolean; email?: string };
export type GroupDetail = { group: Group; leader: boolean; members: Member[] };
export type ArchivedGroup = { id: number; name: string };
export type JoinRequest = { id: number; user_id: number; email: string; created_at: string };
export type Invitation = { id: number; token: string; created_at: string };
export type Treatment = {
  id: number;
  step_id: number;
  completed_at: string | null;
  content: Record<Language, Step>;
};
export type GroupNavigation = {
  last_group_id: number | null;
  pending_count: number;
  pending_groups: { id: number; name: string; count: number }[];
};

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function integer(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function group(value: unknown): Group {
  if (!object(value) || !integer(value.id) || typeof value.name !== 'string' ||
      typeof value.city !== 'string' || typeof value.language !== 'string' ||
      typeof value.description !== 'string' || typeof value.meeting_time !== 'string' ||
      typeof value.audience !== 'string' || typeof value.participant_count !== 'string' ||
      typeof value.goal !== 'string' ||
      !(value.favorite_step === null || (integer(value.favorite_step) && value.favorite_step <= 77)) ||
      !(value.meeting_frequency === null || (integer(value.meeting_frequency) && value.meeting_frequency <= 6)) ||
      !(value.meeting_day === null || (typeof value.meeting_day === 'number' && Number.isInteger(value.meeting_day) && value.meeting_day >= 0 && value.meeting_day <= 6)) ||
      !(value.meeting_period === '' || value.meeting_period === 'morning' || value.meeting_period === 'afternoon' || value.meeting_period === 'evening') ||
      typeof value.discoverable !== 'boolean' || typeof value.open_for_members !== 'boolean' ||
      typeof value.created_at !== 'string') throw new Error('Invalid group');
  return {
    id: value.id, name: value.name, city: value.city, language: value.language,
    description: value.description, meeting_time: value.meeting_time,
    audience: value.audience, participant_count: value.participant_count, goal: value.goal,
    favorite_step: value.favorite_step, meeting_frequency: value.meeting_frequency,
    meeting_day: value.meeting_day, meeting_period: value.meeting_period,
    discoverable: value.discoverable, open_for_members: value.open_for_members, created_at: value.created_at,
  };
}

export type GroupFilters = {
  meeting_frequency: number | null;
  meeting_day: number | null;
  meeting_period: Group['meeting_period'];
};

export function parsePreparation(value: unknown): { notes: string; prepared: boolean } {
  if (!object(value) || typeof value.notes !== 'string' || typeof value.prepared !== 'boolean') {
    throw new Error('Invalid preparation');
  }
  return { notes: value.notes, prepared: value.prepared };
}

export function parseGroupNavigation(value: unknown): GroupNavigation {
  if (!object(value) || !(value.last_group_id === null || integer(value.last_group_id)) ||
      typeof value.pending_count !== 'number' || !Number.isInteger(value.pending_count) || value.pending_count < 0 ||
      !Array.isArray(value.pending_groups)) {
    throw new Error('Invalid group navigation');
  }
  const pendingGroups = value.pending_groups.map((item: unknown) => {
    if (!object(item) || !integer(item.id) || typeof item.name !== 'string' || !integer(item.count)) {
      throw new Error('Invalid pending group');
    }
    return { id: item.id, name: item.name, count: item.count };
  });
  if (pendingGroups.reduce((total, item) => total + item.count, 0) !== value.pending_count) {
    throw new Error('Invalid pending count');
  }
  return { last_group_id: value.last_group_id, pending_count: value.pending_count, pending_groups: pendingGroups };
}

export function groupFilterQuery(filters: GroupFilters): string {
  const params = new URLSearchParams();
  if (filters.meeting_frequency !== null) params.set('meeting_frequency', String(filters.meeting_frequency));
  if (filters.meeting_day !== null) params.set('meeting_day', String(filters.meeting_day));
  if (filters.meeting_period) params.set('meeting_period', filters.meeting_period);
  const query = params.toString();
  return query ? `?${query}` : '';
}

function list<T>(value: unknown, parse: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new Error('Invalid list');
  return value.map(parse);
}

export function parseGroups(value: unknown): { mine: Group[]; discoverable: Group[] } {
  if (!object(value)) throw new Error('Invalid groups');
  return { mine: list(value.mine, group), discoverable: list(value.discoverable, group) };
}

export function parseArchivedGroups(value: unknown): ArchivedGroup[] {
  return list(value, (item) => {
    if (!object(item) || !integer(item.id) || typeof item.name !== 'string') throw new Error('Invalid archived group');
    return { id: item.id, name: item.name };
  });
}

export function parseGroupDetail(value: unknown): GroupDetail {
  if (!object(value) || typeof value.leader !== 'boolean') throw new Error('Invalid group detail');
  return {
    group: group(value.group),
    leader: value.leader,
    members: list(value.members, (item) => {
      if (!object(item) || !integer(item.id) || typeof item.leader !== 'boolean' ||
          (item.email !== undefined && typeof item.email !== 'string')) throw new Error('Invalid member');
      return { id: item.id, leader: item.leader, ...(typeof item.email === 'string' ? { email: item.email } : {}) };
    }),
  };
}

export function parseRequests(value: unknown): JoinRequest[] {
  return list(value, (item) => {
    if (!object(item) || !integer(item.id) || !integer(item.user_id) || typeof item.email !== 'string' ||
        typeof item.created_at !== 'string') throw new Error('Invalid join request');
    return { id: item.id, user_id: item.user_id, email: item.email, created_at: item.created_at };
  });
}

export function parseInvitations(value: unknown): Invitation[] {
  return list(value, (item) => {
    if (!object(item) || !integer(item.id) || typeof item.token !== 'string' ||
        !invitationToken(item.token) || typeof item.created_at !== 'string') throw new Error('Invalid invitation');
    return { id: item.id, token: item.token, created_at: item.created_at };
  });
}

export function parseTreatments(value: unknown): Treatment[] {
  return list(value, (item) => {
    if (!object(item) || !integer(item.id) || !integer(item.step_id) ||
        (item.completed_at !== null && typeof item.completed_at !== 'string')) throw new Error('Invalid treatment');
    const en = parseStep(item.content, 'en');
    const nl = parseStep(item.content, 'nl');
    if (en.id !== item.step_id || nl.id !== item.step_id) throw new Error('Invalid treatment step');
    return { id: item.id, step_id: item.step_id, completed_at: item.completed_at, content: { en, nl } };
  });
}

export function selectTreatment(treatments: Treatment[], stepId: number, preferredId?: number): Treatment | null {
  const matching = treatments.filter((item) => item.step_id === stepId);
  return matching.find((item) => item.id === preferredId)
    ?? matching.filter((item) => item.completed_at === null).sort((a, b) => b.id - a.id)[0]
    ?? matching.sort((a, b) => b.id - a.id)[0]
    ?? null;
}

export function invitationToken(value: string): string | null {
  const input = value.trim();
  const match = /^(?:walkasjesus:\/\/invite\?token=)?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(input);
  return match ? match[1].toLowerCase() : null;
}

export class GroupRequestError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`Group request failed: ${status}`);
    this.status = status;
  }
}

export async function groupRequest(token: string | null, path: string, method = 'GET', data?: object): Promise<unknown> {
  const base = process.env.EXPO_PUBLIC_API_URL;
  if (!base) throw new Error('API URL missing');
  const response = await fetch(`${base.replace(/\/$/, '')}/api/v1/${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Token ${token}` } : {}), ...(data ? { 'Content-Type': 'application/json' } : {}) },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
  if (!response.ok) throw new GroupRequestError(response.status);
  return response.status === 204 ? null : response.json();
}
