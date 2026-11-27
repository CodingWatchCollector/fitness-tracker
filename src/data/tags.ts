import type { FitnessDb } from './db';
import { labelKey } from './equipment';
import type { Tag } from './types';

export interface TagsApi {
  list(): Promise<Tag[]>;
}

export function createTags(db: FitnessDb, ready: Promise<void>): TagsApi {
  return {
    async list() {
      await ready;
      const tags = await db.transaction('r', db.tags, () => db.tags.toArray());
      return tags
        .filter((t) => t.deletedAt === null)
        .sort((a, b) => a.label.localeCompare(b.label, 'en', { sensitivity: 'base' }));
    },
  };
}

export async function resolveTagLabels(
  db: FitnessDb,
  labels: string[],
  t: number,
): Promise<string[]> {
  const live = new Map(
    (await db.tags.toArray())
      .filter((tag) => tag.deletedAt === null)
      .map((tag) => [labelKey(tag.label), tag.id]),
  );
  const ids: string[] = [];
  for (const label of labels) {
    const key = labelKey(label);
    let id = live.get(key);
    if (id === undefined) {
      id = crypto.randomUUID();
      const tag: Tag = { id, label, createdAt: t, updatedAt: t, deletedAt: null };
      await db.tags.add(tag);
      live.set(key, id);
    }
    ids.push(id);
  }
  return ids;
}
