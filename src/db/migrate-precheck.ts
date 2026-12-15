import { config } from "dotenv";
import postgres from "postgres";
import { logSafeError } from "../lib/safe-log";

config({ path: ".env.local" });
config({ path: ".env" });

export interface MigratePrecheckResult {
  ok: boolean;
  existingTicketRows: number;
  message: string;
}

/**
 * NEW-02 pre-flight guard executed before `drizzle-kit migrate`:
 * Stops immediately with a clear Indonesian message if `public.tickets` already contains rows
 * while column `public_token` has not been created yet (preventing a raw SQLSTATE 23502 crash
 * from `0001_add_ticket_public_token.sql`).
 */
export async function checkPublicTokenMigrationPrecondition(
  connectionString: string,
): Promise<MigratePrecheckResult> {
  const client = postgres(connectionString, {
    prepare: false,
    max: 1,
    connect_timeout: 15,
    onnotice: () => {},
  });

  try {
    const [tableRow] = await client<{ exists: boolean }[]>`
      select to_regclass('public.tickets') is not null as exists
    `;
    if (!tableRow?.exists) {
      return {
        ok: true,
        existingTicketRows: 0,
        message: "Pre-check migrasi lulus (tabel public.tickets belum ada / database baru).",
      };
    }

    const [colRow] = await client<{ exists: boolean }[]>`
      select exists (
        select 1
        from information_schema.columns
        where table_schema = 'public'
          and table_name = 'tickets'
          and column_name = 'public_token'
      ) as exists
    `;
    if (colRow?.exists) {
      return {
        ok: true,
        existingTicketRows: 0,
        message: "Pre-check migrasi lulus (kolom public.tickets.public_token sudah tersedia).",
      };
    }

    const [countRow] = await client<{ cnt: number }[]>`
      select count(*)::int as cnt from public.tickets
    `;
    const rowCount = Number(countRow?.cnt ?? 0);
    if (rowCount > 0) {
      return {
        ok: false,
        existingTicketRows: rowCount,
        message: [
          `MIGRASI DIHENTIKAN: Tabel public.tickets sudah berisi ${rowCount} baris, tetapi kolom public_token belum ada.`,
          "Migrasi 0001_add_ticket_public_token.sql menambahkan kolom `public_token text NOT NULL` secara langsung dan tidak dapat dijalankan pada database yang masih memiliki baris tiket tanpa token.",
          "Langkah aman:",
          "1. Jika ada keraguan apakah data ini penting, WAJIB buat cadangan (backup / pg_dump) terlebih dahulu sebelum melakukan tindakan apa pun.",
          "2. Hanya jika kamu yakin 100% seluruh baris tersebut adalah DATA UJI COBA (bukan data produksi), bersihkan data uji dengan `TRUNCATE public.tickets CASCADE;` lalu ulangi urutan `npm run db:migrate`, `npm run db:rls`, `npm run db:seed`, dan `npm run db:verify`.",
        ].join("\n"),
      };
    }

    return {
      ok: true,
      existingTicketRows: 0,
      message: "Pre-check migrasi lulus (public.tickets kosong, aman menjalankan migrasi 0001).",
    };
  } finally {
    await client.end({ timeout: 3 });
  }
}

async function main() {
  const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!connectionString) {
    console.error(
      "MIGRASI DIHENTIKAN: DIRECT_URL atau DATABASE_URL belum disetel. Pastikan environment database tersedia sebelum menjalankan npm run db:migrate.",
    );
    process.exit(1);
  }

  const outcome = await checkPublicTokenMigrationPrecondition(connectionString);
  if (!outcome.ok) {
    console.error(outcome.message);
    process.exit(1);
  }
  console.log(outcome.message);
}

const isDirectCli =
  typeof process.argv[1] === "string" && /migrate-precheck\.(ts|js|mjs|cjs)$/.test(process.argv[1]);

if (isDirectCli) {
  main().catch((err) => {
    logSafeError("[db:migrate:precheck] Pre-check migrasi gagal:", err);
    process.exit(1);
  });
}
