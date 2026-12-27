import type { Collection } from '../background/api';

/**
 * Lists each collection right after its parent, with its full path as the title.
 * Collections whose parent is not in the list are treated as root collections.
 */
export function flattenCollections(collections: Collection[]): Collection[] {
  const ids = new Set(collections.map(({ _id }) => _id));
  const children = Map.groupBy(collections, ({ parent }) =>
    parent && ids.has(parent.$id) ? parent.$id : undefined,
  );
  const list = (parentId?: number, prefix = ''): Collection[] =>
    (children.get(parentId) ?? []).flatMap((collection) => {
      const title = prefix + collection.title;
      return [{ ...collection, title }, ...list(collection._id, `${title} > `)];
    });
  return list();
}
