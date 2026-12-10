import type { ProjectNotes, ProjectState, SavedProject } from '../types/feasibility';
import { createEmptyNotes, createSampleProjectState } from './sampleData';

export const LEGACY_STORAGE_KEY = 'feasibility_study_calculator_v1';
export const PROJECTS_STORAGE_KEY = 'feasibility_study_projects_v1';
export const ACTIVE_PROJECT_STORAGE_KEY = 'feasibility_study_active_project_v1';

export function normalizeProjectNotes(notes?: Partial<ProjectNotes>): ProjectNotes {
  const empty = createEmptyNotes();
  return {
    businessAssumptions:
      typeof notes?.businessAssumptions === 'string'
        ? notes.businessAssumptions
        : empty.businessAssumptions,
    targetMarket:
      typeof notes?.targetMarket === 'string' ? notes.targetMarket : empty.targetMarket,
    risks: Array.isArray(notes?.risks) ? notes.risks : [],
  };
}

export function normalizeProjectState(state: ProjectState): ProjectState {
  return {
    ...state,
    general: {
      ...state.general,
      enableRevenueSharing: Boolean(state.general.enableRevenueSharing),
      revenueSharingRate:
        typeof state.general.revenueSharingRate === 'number' &&
        Number.isFinite(state.general.revenueSharingRate)
          ? state.general.revenueSharingRate
          : 0,
    },
    notes: normalizeProjectNotes(state.notes),
  };
}

function isValidProjectState(obj: unknown): obj is ProjectState {
  if (!obj || typeof obj !== 'object') return false;
  const candidate = obj as ProjectState;
  return Boolean(
    candidate.general &&
      Array.isArray(candidate.revenues) &&
      Array.isArray(candidate.investments) &&
      Array.isArray(candidate.opex),
  );
}

export function generateProjectId(): string {
  return `proj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function duplicateSavedProject(source: SavedProject): SavedProject {
  const clonedState: ProjectState = JSON.parse(JSON.stringify(source.state));
  clonedState.general.projectName = `${clonedState.general.projectName || 'Proyek'} (Salinan)`;
  return {
    id: generateProjectId(),
    updatedAt: new Date().toISOString(),
    state: normalizeProjectState(clonedState),
  };
}

export function loadInitialProjectWorkspace(): {
  projects: SavedProject[];
  activeProjectId: string;
} {
  try {
    const rawList = window.localStorage.getItem(PROJECTS_STORAGE_KEY);
    if (rawList) {
      const parsed = JSON.parse(rawList) as SavedProject[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const valid = parsed
          .filter((item) => item && typeof item.id === 'string' && isValidProjectState(item.state))
          .map((item) => ({
            ...item,
            state: normalizeProjectState(item.state),
          }));
        if (valid.length > 0) {
          const savedActive = window.localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY);
          const matchedActive = valid.find((p) => p.id === savedActive)?.id ?? valid[0].id;
          return { projects: valid, activeProjectId: matchedActive };
        }
      }
    }

    // Backward-compatible migration from single-project localStorage key
    const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const legacyParsed = JSON.parse(legacyRaw);
      if (isValidProjectState(legacyParsed)) {
        const migrated: SavedProject = {
          id: 'proj-initial-1',
          updatedAt: new Date().toISOString(),
          state: normalizeProjectState(legacyParsed),
        };
        return { projects: [migrated], activeProjectId: migrated.id };
      }
    }
  } catch {
    // Fall back gracefully if storage is unavailable or malformed
  }

  const initial: SavedProject = {
    id: 'proj-initial-1',
    updatedAt: new Date().toISOString(),
    state: createSampleProjectState(),
  };
  return { projects: [initial], activeProjectId: initial.id };
}
