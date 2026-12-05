/**
 * Trabajo de mantenimiento de las invitaciones (src/server/cron/jobs/team.ts): llama a team_invitations_expire_due con la clave de
 * servicio, devuelve cuántas caducó y no publica mensajes de la base. Todavía no está en HOUSEKEEPING_JOBS (lo hace el integrador).
 */
import { describe, expect, it, vi } from "vitest";
import { CronJobError, type CronContext } from "@/server/cron/housekeeping";
import { teamInvitationsExpire } from "@/server/cron/jobs/team";

const ctxWith = (db: CronContext["db"]): CronContext => ({ db, signal: new AbortController().signal }) as CronContext;

describe("team_invitations_expire", () => {
  it("tiene un nombre estable en minúsculas y guiones bajos", () => {
    expect(teamInvitationsExpire.name).toBe("team_invitations_expire");
    expect(teamInvitationsExpire.name).toMatch(/^[a-z][a-z0-9_]*$/);
  });

  it("llama a la función SQL sin argumentos (el reloj es el de la base), con la señal, y devuelve el recuento", async () => {
    const rpc = vi.fn(async () => ({ data: 3, error: null }));
    const ctx = ctxWith({ rpc } as never);
    expect(await teamInvitationsExpire.run(ctx)).toEqual({ count: 3 });
    expect(rpc).toHaveBeenCalledWith("team_invitations_expire_due", undefined, ctx.signal);
  });

  it("sin cliente de base de datos, «not_configured»; con error, solo el código; con una respuesta rara, «bad_result»", async () => {
    await expect(teamInvitationsExpire.run(ctxWith(null as never))).rejects.toMatchObject({ code: "not_configured" });
    const failing = ctxWith({ rpc: async () => ({ data: null, error: { code: "42501", message: "permission denied for secret_table x@y.test" } }) } as never);
    const err = await teamInvitationsExpire.run(failing).catch((e) => e as CronJobError);
    expect(err).toBeInstanceOf(CronJobError);
    expect(err).toMatchObject({ code: "db_error", detail: { sqlstate: "42501" } });
    expect(JSON.stringify(err)).not.toContain("x@y.test");
    for (const data of ["3", -1, 1.5, null]) {
      await expect(teamInvitationsExpire.run(ctxWith({ rpc: async () => ({ data, error: null }) } as never))).rejects.toMatchObject({ code: "bad_result" });
    }
  });
});

import { HOUSEKEEPING_JOBS } from "@/server/cron/registry";

describe("registro de trabajos de mantenimiento", () => {
  it("el barrido de invitaciones está en HOUSEKEEPING_JOBS (si no, nada caduca ni se purga: huellas, pistas y traza se quedarían para siempre)", () => {
    expect(HOUSEKEEPING_JOBS).toContain(teamInvitationsExpire);
    expect(new Set(HOUSEKEEPING_JOBS.map((j) => j.name)).size).toBe(HOUSEKEEPING_JOBS.length);
  });
});
