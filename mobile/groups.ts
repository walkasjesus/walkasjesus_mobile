import { parseStep, searchSteps } from './catalog.ts';
import type { Language, Step } from './catalog';

export type Group = {
  id: number;
  name: string;
  city: string;
  language: string;
  description: string;
  audience: string;
  participant_count: string;
  max_participants: number | null;
  active_member_count: number | null;
  map_latitude: number | null;
  map_longitude: number | null;
  map_label: string;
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
export type Member = { id: number; leader: boolean; name: string; email: string; phone: string };
export type GroupDetail = { group: Group; leader: boolean; members: Member[] };
export type GroupDrawing = { groupId: number; url: string | null };
export type ArchivedGroup = { id: number; name: string };
export type JoinRequest = { id: number; user_id: number; email: string; created_at: string; returning: boolean };
export type Invitation = { id: number; token: string; created_at: string };
export type StepProposal = { step_id: number; proposers: { id: number; name: string }[]; mine: boolean };
export type Treatment = {
  id: number;
  step_id: number;
  completed_at: string | null;
  content: Record<Language, Step>;
};
export function searchNewGroupSteps(steps: Step[], treatments: Treatment[], query: string): Step[] {
  const completed = new Set(treatments.filter((item) => item.completed_at !== null).map((item) => item.step_id));
  return searchSteps(steps.filter((step) => !completed.has(step.id)), query);
}
export type GroupNavigation = {
  last_group_id: number | null;
  pending_count: number;
  pending_groups: { id: number; name: string; count: number }[];
  invitation_groups: { id: number; count: number }[];
  welcomes: GroupWelcome[];
};
export type GroupWelcome = { id: number; first_group: boolean; group: Group };
export type GroupStepStatus = {
  group: { id: number; name: string } | null;
  steps: Record<number, 'active' | 'completed'>;
};
export type GroupStepNotices = {
  last_group_id: number | null;
  groups: { id: number; unread: number; through: number; steps: { id: number; unread: number }[] }[];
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
  const capacity = value.max_participants ?? null;
  const members = value.active_member_count ?? null;
  const latitude = value.map_latitude ?? null;
  const longitude = value.map_longitude ?? null;
  const mapLabel = value.map_label === undefined ? '' : value.map_label;
  if (!(capacity === null || integer(capacity)) ||
      !(members === null || (typeof members === 'number' && Number.isInteger(members) && members >= 0)) ||
      !((latitude === null && longitude === null) ||
        (typeof latitude === 'number' && Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
         typeof longitude === 'number' && Number.isFinite(longitude) && Math.abs(longitude) <= 180)) ||
      typeof mapLabel !== 'string') throw new Error('Invalid group size or map location');
  return {
    id: value.id, name: value.name, city: value.city, language: value.language,
    description: value.description, meeting_time: value.meeting_time,
    audience: value.audience, participant_count: value.participant_count, goal: value.goal,
    max_participants: capacity, active_member_count: members, map_latitude: latitude, map_longitude: longitude, map_label: mapLabel,
    favorite_step: value.favorite_step, meeting_frequency: value.meeting_frequency,
    meeting_day: value.meeting_day, meeting_period: value.meeting_period,
    discoverable: value.discoverable, open_for_members: value.open_for_members, created_at: value.created_at,
  };
}

export type GroupFilters = {
  meeting_frequency: number | null;
  meeting_day: number | null;
  meeting_period: Group['meeting_period'];
  language?: string;
  audience?: string;
  city?: string;
  max_participants?: number | null;
  max_members?: number | null;
};

export function parsePreparation(value: unknown): { notes: string; prepared: boolean; notes_document: unknown } {
  if (!object(value) || typeof value.notes !== 'string' || typeof value.prepared !== 'boolean') {
    throw new Error('Invalid preparation');
  }
  return { notes: value.notes, prepared: value.prepared, notes_document: value.notes_document ?? null };
}

export function parseGroupNavigation(value: unknown): GroupNavigation {
  if (!object(value) || !(value.last_group_id === null || integer(value.last_group_id)) ||
      typeof value.pending_count !== 'number' || !Number.isInteger(value.pending_count) || value.pending_count < 0 ||
      !Array.isArray(value.pending_groups) || !Array.isArray(value.invitation_groups) || !Array.isArray(value.welcomes)) {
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
  const invitationGroups = value.invitation_groups.map((item: unknown) => {
    if (!object(item) || !integer(item.id) || !integer(item.count)) throw new Error('Invalid invitation group');
    return { id: item.id, count: item.count };
  });
  const welcomes = value.welcomes.map((item: unknown) => {
    if (!object(item) || !integer(item.id) || typeof item.first_group !== 'boolean') throw new Error('Invalid group welcome');
    return { id: item.id, first_group: item.first_group, group: group(item.group) };
  });
  if (new Set(invitationGroups.map((item: { id: number }) => item.id)).size !== invitationGroups.length ||
      new Set(welcomes.map((item: GroupWelcome) => item.id)).size !== welcomes.length) {
    throw new Error('Duplicate group notifications');
  }
  return { last_group_id: value.last_group_id, pending_count: value.pending_count, pending_groups: pendingGroups,
    invitation_groups: invitationGroups, welcomes };
}

export function parseGroupStepStatus(value: unknown): GroupStepStatus {
  if (!object(value) || !Array.isArray(value.steps)) throw new Error('Invalid group step status');
  let group: GroupStepStatus['group'] = null;
  if (value.group !== null) {
    if (!object(value.group) || !integer(value.group.id) || typeof value.group.name !== 'string') {
      throw new Error('Invalid group step status');
    }
    group = { id: value.group.id, name: value.group.name };
  }
  const steps: GroupStepStatus['steps'] = {};
  for (const item of value.steps) {
    if (!object(item) || !integer(item.id) || item.id > 77 ||
        (item.status !== 'active' && item.status !== 'completed') || item.id in steps) {
      throw new Error('Invalid group step status');
    }
    steps[item.id] = item.status;
  }
  if (value.group === null && value.steps.length) throw new Error('Invalid group step status');
  return { group, steps };
}

export function parseGroupStepNotices(value: unknown): GroupStepNotices {
  if (!object(value) || !(value.last_group_id === null || integer(value.last_group_id)) || !Array.isArray(value.groups)) {
    throw new Error('Invalid group step notifications');
  }
  const groups = value.groups.map((item: unknown) => {
    if (!object(item) || !integer(item.id) || !integer(item.unread) || !integer(item.through) || !Array.isArray(item.steps)) {
      throw new Error('Invalid group step notifications');
    }
    const steps = item.steps.map((step: unknown) => {
      if (!object(step) || !integer(step.id) || step.id > 77 || !integer(step.unread)) {
        throw new Error('Invalid group step notification');
      }
      return { id: step.id, unread: step.unread };
    });
    if (new Set(steps.map((step: { id: number }) => step.id)).size !== steps.length ||
        steps.reduce((sum: number, step: { unread: number }) => sum + step.unread, 0) !== item.unread) {
      throw new Error('Invalid group step notification counts');
    }
    return { id: item.id, unread: item.unread, through: item.through, steps };
  });
  if (new Set(groups.map((group: { id: number }) => group.id)).size !== groups.length) {
    throw new Error('Duplicate group step notifications');
  }
  return { last_group_id: value.last_group_id, groups };
}

export function groupFilterQuery(filters: GroupFilters): string {
  const params = new URLSearchParams();
  if (filters.meeting_frequency !== null) params.set('meeting_frequency', String(filters.meeting_frequency));
  if (filters.meeting_day !== null) params.set('meeting_day', String(filters.meeting_day));
  if (filters.meeting_period) params.set('meeting_period', filters.meeting_period);
  for (const name of ['language', 'audience', 'city'] as const) {
    const value = filters[name]?.trim();
    if (value) params.set(name, value);
  }
  for (const name of ['max_participants', 'max_members'] as const) {
    if (filters[name] !== null && filters[name] !== undefined) params.set(name, String(filters[name]));
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

function list<T>(value: unknown, parse: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new Error('Invalid list');
  return value.map(parse);
}

export function parseGroups(value: unknown): { mine: Group[]; discoverable: Group[]; requested_group_ids: number[] } {
  if (!object(value) || !Array.isArray(value.requested_group_ids) ||
      !value.requested_group_ids.every(integer) || new Set(value.requested_group_ids).size !== value.requested_group_ids.length) {
    throw new Error('Invalid groups');
  }
  return { mine: list(value.mine, group), discoverable: list(value.discoverable, group), requested_group_ids: value.requested_group_ids };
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
          typeof item.name !== 'string' || typeof item.email !== 'string' || typeof item.phone !== 'string') throw new Error('Invalid member');
      return { id: item.id, leader: item.leader, name: item.name, email: item.email, phone: item.phone };
    }),
  };
}

export function parseRequests(value: unknown): JoinRequest[] {
  return list(value, (item) => {
    if (!object(item) || !integer(item.id) || !integer(item.user_id) || typeof item.email !== 'string' ||
        typeof item.created_at !== 'string' || typeof item.returning !== 'boolean') throw new Error('Invalid join request');
    return { id: item.id, user_id: item.user_id, email: item.email, created_at: item.created_at, returning: item.returning };
  });
}

export function parseInvitations(value: unknown): Invitation[] {
  return list(value, (item) => {
    if (!object(item) || !integer(item.id) || typeof item.token !== 'string' ||
        !invitationToken(item.token) || typeof item.created_at !== 'string') throw new Error('Invalid invitation');
    return { id: item.id, token: item.token, created_at: item.created_at };
  });
}

export function parseStepProposals(value: unknown): StepProposal[] {
  const seen = new Set<number>();
  return list(value, (item) => {
    if (!object(item) || !integer(item.step_id) || item.step_id > 77 || seen.has(item.step_id) ||
        typeof item.mine !== 'boolean') throw new Error('Invalid step proposal');
    seen.add(item.step_id);
    const ids = new Set<number>();
    const proposers = list(item.proposers, (proposer) => {
      if (!object(proposer) || !integer(proposer.id) || ids.has(proposer.id) || typeof proposer.name !== 'string') {
        throw new Error('Invalid step proposer');
      }
      ids.add(proposer.id);
      return { id: proposer.id, name: proposer.name };
    });
    if (!proposers.length) throw new Error('Invalid step proposal');
    return { step_id: item.step_id, proposers, mine: item.mine };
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

export { GroupRequestError, apiRequest as groupRequest } from './offline.ts';
