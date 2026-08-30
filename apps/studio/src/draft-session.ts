import {
  deriveInverseCommandBatch,
  type CanonicalProjectCommand,
  type InverseCommandBatch,
  type ProjectDocument
} from "@steadymag/document-model";

/** The minimum server-owned draft data needed to serialize command writes. */
export interface DraftSessionProject {
  id: string;
  draftDocument: ProjectDocument;
  draftVersion: number;
}

export interface DraftPayload<Project extends DraftSessionProject, Assets> {
  project: Project;
  assets: Assets;
}

export interface DraftSessionTransport<Project extends DraftSessionProject, Assets> {
  load(projectId: string): Promise<DraftPayload<Project, Assets>>;
  write(input: {
    commands: readonly CanonicalProjectCommand[];
    expectedVersion: number;
    projectId: string;
  }): Promise<DraftPayload<Project, Assets>>;
}

export interface DraftSessionSnapshot<Project extends DraftSessionProject, Assets> {
  assets: Assets;
  canRedo: boolean;
  canUndo: boolean;
  loadingProjectId: string | null;
  pendingWrites: number;
  project: Project | null;
}

export type DraftLoadResult<Project extends DraftSessionProject> =
  | { kind: "loaded"; project: Project }
  | { kind: "stale" }
  | { error: unknown; kind: "failed" };

export type DraftWriteResult =
  | { changed: boolean; kind: "saved" }
  | { kind: "skipped" }
  | { error: unknown; kind: "failed"; reloaded: boolean };

type DraftSessionListener<Project extends DraftSessionProject, Assets> =
  (snapshot: DraftSessionSnapshot<Project, Assets>) => void;

/** One completed author action. `baseVersion` is diagnostic metadata only;
 * replay always uses the latest authoritative expected version in the FIFO. */
export interface DraftHistoryEntry extends InverseCommandBatch {
  baseVersion: number;
}

const documentsMatch = (left: ProjectDocument, right: ProjectDocument): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

/**
 * Owns the transient lifetime of one route's draft. It is deliberately the
 * sole owner of async loading, route-generation-scoped FIFO expected-version
 * writes and inverse-command history; React only renders the session snapshot.
 */
export class DraftSession<Project extends DraftSessionProject, Assets> {
  #assets: Assets;
  #emptyAssetsValue: Assets;
  #historyLimit: number;
  #listeners = new Set<DraftSessionListener<Project, Assets>>();
  #loadToken = 0;
  #loadingProjectId: string | null = null;
  #pendingWritesByGeneration = new Map<number, number>();
  #project: Project | null = null;
  #redo: DraftHistoryEntry[] = [];
  #transport: DraftSessionTransport<Project, Assets>;
  #undo: DraftHistoryEntry[] = [];
  #writeGeneration = 0;
  #writeTails = new Map<number, Promise<void>>();

  public constructor({
    emptyAssets,
    historyLimit = 100,
    transport
  }: {
    emptyAssets: Assets;
    historyLimit?: number;
    transport: DraftSessionTransport<Project, Assets>;
  }) {
    this.#emptyAssetsValue = structuredClone(emptyAssets);
    this.#assets = structuredClone(emptyAssets);
    this.#historyLimit = historyLimit;
    this.#transport = transport;
  }

  public get hasPendingWrites(): boolean {
    return this.#pendingWritesForCurrentGeneration > 0;
  }

  public get snapshot(): DraftSessionSnapshot<Project, Assets> {
    return {
      assets: this.#assets,
      canRedo: this.#pendingWritesForCurrentGeneration === 0 && this.#redo.length > 0,
      canUndo: this.#pendingWritesForCurrentGeneration === 0 && this.#undo.length > 0,
      loadingProjectId: this.#loadingProjectId,
      pendingWrites: this.#pendingWritesForCurrentGeneration,
      project: this.#project
    };
  }

  public subscribe(listener: DraftSessionListener<Project, Assets>): () => void {
    this.#listeners.add(listener);
    listener(this.snapshot);
    return () => this.#listeners.delete(listener);
  }

  /** Invalidates route-scoped loads and blocks queued writes from old routes. */
  public clear(): void {
    this.#loadToken += 1;
    this.#advanceWriteGeneration();
    this.#loadingProjectId = null;
    this.#project = null;
    this.#assets = this.#emptyAssets();
    this.#clearHistory();
    this.#emit();
  }

  #clearHistory(): void {
    this.#undo = [];
    this.#redo = [];
  }

  public async load(projectId: string): Promise<DraftLoadResult<Project>> {
    const loadToken = ++this.#loadToken;
    this.#advanceWriteGeneration();
    this.#loadingProjectId = projectId;
    this.#project = null;
    this.#assets = this.#emptyAssets();
    this.#clearHistory();
    this.#emit();

    try {
      const payload = await this.#transport.load(projectId);
      if (loadToken !== this.#loadToken) return { kind: "stale" };
      this.#assertPayloadProjectId(payload, projectId);
      this.#acceptPayload(payload);
      this.#loadingProjectId = null;
      this.#emit();
      return { kind: "loaded", project: payload.project };
    } catch (error) {
      if (loadToken !== this.#loadToken) return { kind: "stale" };
      this.#loadingProjectId = null;
      this.#emit();
      return { error, kind: "failed" };
    }
  }

  public async reload(projectId = this.#project?.id): Promise<DraftLoadResult<Project>> {
    if (!projectId || this.#project?.id !== projectId) return { kind: "stale" };
    return this.load(projectId);
  }

  /**
   * Reconciles an external write (for example, a workspace-global style
   * propagation) without temporarily dropping the current project. Keeping the
   * route payload mounted preserves Canvas selection and its contextual panel;
   * history still clears because its inverse commands target the old version.
   */
  public async refreshExternal(projectId = this.#project?.id): Promise<DraftLoadResult<Project>> {
    if (!projectId || this.#project?.id !== projectId || this.hasPendingWrites) return { kind: "stale" };
    const loadToken = ++this.#loadToken;
    this.#advanceWriteGeneration();
    this.#loadingProjectId = projectId;
    this.#clearHistory();
    this.#emit();

    try {
      const payload = await this.#transport.load(projectId);
      if (loadToken !== this.#loadToken) return { kind: "stale" };
      this.#assertPayloadProjectId(payload, projectId);
      this.#acceptPayload(payload);
      this.#loadingProjectId = null;
      this.#emit();
      return { kind: "loaded", project: payload.project };
    } catch (error) {
      if (loadToken !== this.#loadToken) return { kind: "stale" };
      this.#loadingProjectId = null;
      this.#emit();
      return { error, kind: "failed" };
    }
  }

  public save(
    commands: readonly CanonicalProjectCommand[],
    { recordHistory = true }: { recordHistory?: boolean } = {}
  ): Promise<DraftWriteResult> {
    if (commands.length === 0) return Promise.resolve({ changed: false, kind: "saved" });
    const queuedProject = this.#project;
    if (!queuedProject) return Promise.resolve({ kind: "skipped" });
    const projectId = queuedProject.id;
    const baseVersion = queuedProject.draftVersion;
    const writeGeneration = this.#writeGeneration;
    const frozenCommands = structuredClone([...commands]);
    this.#incrementPendingWrites(writeGeneration);
    this.#emit();

    const execute = async (): Promise<DraftWriteResult> => {
      const currentProject = this.#project;
      if (!currentProject || currentProject.id !== projectId || writeGeneration !== this.#writeGeneration) {
        return { kind: "skipped" };
      }

      let history: DraftHistoryEntry | null = null;
      if (recordHistory) {
        try {
          history = { ...deriveInverseCommandBatch(currentProject.draftDocument, frozenCommands), baseVersion };
        } catch (error) {
          // No request was made, so the current draft and its queue remain
          // authoritative. A local command/inversion failure must not discard
          // unrelated history by pretending it was an expected-version error.
          return { error, kind: "failed", reloaded: false };
        }
      }

      try {
        const payload = await this.#transport.write({
          commands: frozenCommands,
          expectedVersion: currentProject.draftVersion,
          projectId
        });
        if (writeGeneration !== this.#writeGeneration || this.#project?.id !== projectId) return { kind: "skipped" };
        this.#assertPayloadProjectId(payload, projectId);

        const changed = !documentsMatch(currentProject.draftDocument, payload.project.draftDocument);
        this.#acceptPayload(payload);
        if (history && changed) this.#recordHistory(history);
        this.#emit();
        return { changed, kind: "saved" };
      } catch (error) {
        if (writeGeneration !== this.#writeGeneration || this.#project?.id !== projectId) {
          return { kind: "skipped" };
        }
        // Every queued intent was derived from the version that just failed.
        // Do not replay it against the recovery load.
        this.#advanceWriteGeneration();
        const reloaded = await this.#reloadAfterWriteFailure(projectId);
        return { error, kind: "failed", reloaded };
      }
    };

    const writeTail = this.#writeTails.get(writeGeneration) ?? Promise.resolve();
    const queued = writeTail.then(execute, execute);
    const nextWriteTail = queued.then(() => undefined, () => undefined);
    this.#writeTails.set(writeGeneration, nextWriteTail);
    void nextWriteTail.finally(() => {
      if (this.#writeTails.get(writeGeneration) === nextWriteTail) {
        this.#writeTails.delete(writeGeneration);
      }
    });
    return queued.finally(() => {
      this.#decrementPendingWrites(writeGeneration);
      this.#emit();
    });
  }

  public async undo(): Promise<DraftWriteResult> {
    if (this.hasPendingWrites) return { kind: "skipped" };
    const entry = this.#undo.at(-1);
    if (!entry) return { kind: "skipped" };

    const result = await this.save(entry.inverse, { recordHistory: false });
    if (result.kind !== "saved") return result;
    this.#undo.pop();
    this.#redo.push(entry);
    this.#emit();
    return result;
  }

  public async redo(): Promise<DraftWriteResult> {
    if (this.hasPendingWrites) return { kind: "skipped" };
    const entry = this.#redo.at(-1);
    if (!entry) return { kind: "skipped" };

    const result = await this.save(entry.forward, { recordHistory: false });
    if (result.kind !== "saved") return result;
    this.#redo.pop();
    this.#undo.push(entry);
    this.#emit();
    return result;
  }

  #acceptPayload(payload: DraftPayload<Project, Assets>): void {
    this.#project = payload.project;
    this.#assets = payload.assets;
  }

  #assertPayloadProjectId(payload: DraftPayload<Project, Assets>, projectId: string): void {
    if (payload.project.id !== projectId) {
      throw new Error(`Draft transport returned ${payload.project.id} while ${projectId} was requested`);
    }
  }

  #emptyAssets(): Assets {
    return structuredClone(this.#emptyAssetsValue) as Assets;
  }

  get #pendingWritesForCurrentGeneration(): number {
    return this.#pendingWritesByGeneration.get(this.#writeGeneration) ?? 0;
  }

  #incrementPendingWrites(generation: number): void {
    const current = this.#pendingWritesByGeneration.get(generation) ?? 0;
    this.#pendingWritesByGeneration.set(generation, current + 1);
  }

  #decrementPendingWrites(generation: number): void {
    const current = this.#pendingWritesByGeneration.get(generation) ?? 0;
    if (current <= 1) this.#pendingWritesByGeneration.delete(generation);
    else this.#pendingWritesByGeneration.set(generation, current - 1);
  }

  /**
   * Stale requests cannot always be aborted by the transport. Detach their
   * queue bookkeeping as soon as a route/current-draft generation changes;
   * their guarded completion still cannot mutate the active generation.
   */
  #advanceWriteGeneration(): void {
    this.#pendingWritesByGeneration.delete(this.#writeGeneration);
    this.#writeTails.delete(this.#writeGeneration);
    this.#writeGeneration += 1;
  }

  #emit(): void {
    const snapshot = this.snapshot;
    for (const listener of this.#listeners) listener(snapshot);
  }

  #recordHistory(entry: DraftHistoryEntry): void {
    this.#undo.push(entry);
    if (this.#undo.length > this.#historyLimit) this.#undo.shift();
    this.#redo = [];
  }

  async #reloadAfterWriteFailure(projectId: string): Promise<boolean> {
    if (this.#project?.id !== projectId) return false;
    const reload = await this.load(projectId);
    return reload.kind === "loaded";
  }
}
