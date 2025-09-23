import type { DiscussionTopic, Group, Post } from '../types';

const STORAGE_KEY = 'board-state';

interface BoardState {
  posts: Post[];
  groups: Group[];
  topic: DiscussionTopic | null;
  updatedAt: string;
}

interface BoardUpdate {
  posts?: Post[];
  groups?: Group[];
  topic?: DiscussionTopic | null;
}

interface Env {
  IDEA_BOARD: DurableObjectNamespace<IdeaBoardDurableObject>;
}

interface DurableObjectNamespace<T = unknown> {
  idFromName(name: string): DurableObjectId<T>;
  get(id: DurableObjectId<T>): DurableObjectStub<T>;
}

interface DurableObjectId<T = unknown> {}

interface DurableObjectStub<T = unknown> {
  fetch(request: Request): Promise<Response>;
}

interface DurableObjectState {
  storage: {
    get<TValue>(key: string): Promise<TValue | undefined>;
    put<TValue>(key: string, value: TValue): Promise<void>;
    delete(key: string): Promise<boolean>;
  };
}

const allowHeaders = 'content-type';
const allowMethods = 'GET,PUT,PATCH,DELETE,OPTIONS';

function defaultBoardState(): BoardState {
  return {
    posts: [],
    groups: [],
    topic: null,
    updatedAt: new Date().toISOString(),
  };
}

function jsonResponse(data: unknown, origin: string | null, init?: ResponseInit): Response {
  return new Response(JSON.stringify(data, null, 2), {
    ...init,
    headers: {
      'content-type': 'application/json',
      'access-control-allow-origin': origin ?? '*',
      'access-control-allow-headers': allowHeaders,
      'access-control-allow-methods': allowMethods,
      'cache-control': 'no-store',
      ...(init?.headers ?? {}),
    },
  });
}

function emptyResponse(status: number, origin: string | null): Response {
  return new Response(null, {
    status,
    headers: {
      'access-control-allow-origin': origin ?? '*',
      'access-control-allow-headers': allowHeaders,
      'access-control-allow-methods': allowMethods,
      'cache-control': 'no-store',
    },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (!url.pathname.startsWith('/api/board')) {
      return new Response('Not found', { status: 404 });
    }

    const segments = url.pathname.replace(/^\/api\/board\/?/, '').split('/').filter(Boolean);
    const boardId = segments.shift() ?? 'default';
    const id = env.IDEA_BOARD.idFromName(boardId);
    const stub = env.IDEA_BOARD.get(id);
    const forward = new URL(request.url);
    forward.pathname = `/${segments.join('/')}`.replace(/\/$/, '') || '/';

    return stub.fetch(new Request(forward.toString(), request));
  },
};

export class IdeaBoardDurableObject {
  private state: DurableObjectState;

  constructor(state: DurableObjectState) {
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('origin');

    if (request.method === 'OPTIONS') {
      return emptyResponse(204, origin);
    }

    if (url.pathname !== '/') {
      return jsonResponse({ error: 'Not found' }, origin, { status: 404 });
    }

    try {
      switch (request.method) {
        case 'GET':
          return jsonResponse(await this.readState(), origin);
        case 'PUT':
          return jsonResponse(await this.replaceState(request), origin);
        case 'PATCH':
          return jsonResponse(await this.updateState(request), origin);
        case 'DELETE':
          await this.state.storage.delete(STORAGE_KEY);
          return jsonResponse(defaultBoardState(), origin);
        default:
          return jsonResponse({ error: 'Method not allowed' }, origin, { status: 405 });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      return jsonResponse({ error: message }, origin, { status: 400 });
    }
  }

  private async readState(): Promise<BoardState> {
    const stored = await this.state.storage.get<BoardState>(STORAGE_KEY);
    if (stored) {
      return stored;
    }
    const defaults = defaultBoardState();
    await this.state.storage.put(STORAGE_KEY, defaults);
    return defaults;
  }

  private async replaceState(request: Request): Promise<BoardState> {
    const payload = (await request.json()) as BoardState;
    this.assertFullState(payload);
    const nextState: BoardState = { ...payload, updatedAt: new Date().toISOString() };
    await this.state.storage.put(STORAGE_KEY, nextState);
    return nextState;
  }

  private async updateState(request: Request): Promise<BoardState> {
    const payload = (await request.json()) as BoardUpdate;
    const current = await this.readState();
    const next: BoardState = {
      posts: payload.posts !== undefined ? this.assertPosts(payload.posts) : current.posts,
      groups: payload.groups !== undefined ? this.assertGroups(payload.groups) : current.groups,
      topic: payload.topic !== undefined ? this.assertTopic(payload.topic) : current.topic,
      updatedAt: new Date().toISOString(),
    };
    await this.state.storage.put(STORAGE_KEY, next);
    return next;
  }

  private assertFullState(state: BoardState): asserts state is BoardState {
    if (!('posts' in state) || !('groups' in state) || !('topic' in state)) {
      throw new Error('Invalid board payload');
    }
    this.assertPosts(state.posts);
    this.assertGroups(state.groups);
    this.assertTopic(state.topic);
  }

  private assertPosts(posts: unknown): Post[] {
    if (!Array.isArray(posts)) {
      throw new Error('posts must be an array');
    }
    for (const post of posts) {
      if (!post || typeof post !== 'object') {
        throw new Error('posts must contain objects');
      }
      const { id, author, content, groupId, comments, votes } = post as Post;
      if (typeof id !== 'string' || typeof author !== 'string' || typeof content !== 'string' || typeof groupId !== 'string') {
        throw new Error('post is missing required fields');
      }
      if (!Array.isArray(comments) || !Array.isArray(votes)) {
        throw new Error('post comments and votes must be arrays');
      }
    }
    return posts as Post[];
  }

  private assertGroups(groups: unknown): Group[] {
    if (!Array.isArray(groups)) {
      throw new Error('groups must be an array');
    }
    for (const group of groups) {
      if (!group || typeof group !== 'object') {
        throw new Error('groups must contain objects');
      }
      const { id, name, color } = group as Group;
      if (typeof id !== 'string' || typeof name !== 'string' || typeof color !== 'string') {
        throw new Error('group is missing required fields');
      }
    }
    return groups as Group[];
  }

  private assertTopic(topic: unknown): DiscussionTopic | null {
    if (topic === null) {
      return null;
    }
    if (!topic || typeof topic !== 'object') {
      throw new Error('topic must be an object or null');
    }
    const { title, description } = topic as DiscussionTopic;
    if (typeof title !== 'string' || typeof description !== 'string') {
      throw new Error('topic is missing required fields');
    }
    return topic as DiscussionTopic;
  }
}
