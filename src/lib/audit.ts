import { sql } from "./db";

export async function audit(
  actorUserId: string | null,
  action: string,
  detail: string,
  entity?: string,
  entityId?: string,
): Promise<void> {
  await sql(
    `insert into audit_log (actor_user_id, action, detail, entity, entity_id)
     values ($1, $2, $3, $4, $5)`,
    [actorUserId, action, detail, entity ?? null, entityId ?? null],
  );
}
