/*
 * db.js — Supabase data layer for Campus Club Events.
 *
 * Uses the existing window.AppDB contract consumed by app.js.
 * The browser client uses only the Supabase publishable/anon key from config.js.
 * PostgreSQL remains responsible for enforcing NOT NULL, UNIQUE, CHECK, and FK
 * constraints; this file intentionally does not duplicate those checks.
 */

(function () {
  "use strict";

  let client = null;
  let mode = "offline"; // "supabase" | "offline"
  let statusMessage = "Supabase is not configured. Add your project URL and publishable/anon key in config.js.";
  let lastLog = {
    ok: false,
    action: "INIT",
    message: statusMessage,
    at: new Date().toLocaleTimeString()
  };

  const TABLES = {
    clubs: {
      name: "clubs",
      columns: [
        { key: "id", badge: "PK" },
        { key: "name" },
        { key: "category" },
        { key: "contact_email" }
      ]
    },
    events: {
      name: "events",
      columns: [
        { key: "id", badge: "PK" },
        { key: "club_id", badge: "FK" },
        { key: "title" },
        { key: "event_date" },
        { key: "location" },
        { key: "capacity" }
      ]
    },
    rsvps: {
      name: "rsvps",
      columns: [
        { key: "id", badge: "PK" },
        { key: "event_id", badge: "FK" },
        { key: "student_name" },
        { key: "student_email" },
        { key: "created_at" }
      ]
    }
  };

  function recordLog(ok, action, message) {
    lastLog = {
      ok,
      action,
      message,
      at: new Date().toLocaleTimeString()
    };
  }

  function isNetworkError(error) {
    const message = String(error && error.message ? error.message : error || "");
    return /failed to fetch|fetch failed|network|timeout|connection|load failed|offline/i.test(message);
  }

  function toErrorObject(error) {
    // Supabase/PostgREST errors are passed through unchanged. This conversion
    // is only for JavaScript/network exceptions where no Supabase error exists.
    if (error && typeof error === "object" && "message" in error) return error;
    return {
      code: "CLIENT_ERROR",
      message: String(error || "Unknown client error"),
      details: null
    };
  }

  function failure(action, error) {
    const realError = toErrorObject(error);
    recordLog(false, action, realError.message || "Database operation failed.");

    if (isNetworkError(realError)) {
      mode = "offline";
      statusMessage =
        "Supabase is unreachable. If this is a free-plan project, it may be paused; resume it in the Supabase dashboard, then refresh this app.";
    }

    return { ok: false, error: realError };
  }

  function requireClient() {
    if (!client) {
      throw {
        code: "SUPABASE_NOT_CONNECTED",
        message: statusMessage,
        details: null
      };
    }
    return client;
  }

  async function runMutation(action, query, successMessage) {
    try {
      const { data, error } = await query;
      if (error) return failure(action, error);

      const row = Array.isArray(data) ? (data[0] || null) : data;
      recordLog(true, action, successMessage(row));
      return {
        ok: true,
        data: row,
        summary: successMessage(row)
      };
    } catch (error) {
      return failure(action, error);
    }
  }

  window.AppDB = {
    async init() {
      const cfg = window.APP_CONFIG || {};
      const url = cfg.SUPABASE_URL;
      const key = cfg.SUPABASE_ANON_KEY;

      if (!url || !key) {
        client = null;
        mode = "offline";
        statusMessage =
          "Supabase is not configured. Add SUPABASE_URL and SUPABASE_ANON_KEY in config.js. If the project was paused, resume it in Supabase and try again.";
        recordLog(false, "INIT", statusMessage);
        return { mode, message: statusMessage };
      }

      if (!window.supabase || typeof window.supabase.createClient !== "function") {
        client = null;
        mode = "offline";
        statusMessage =
          "The Supabase JavaScript library did not load. Check your internet connection and the Supabase script in index.html, then refresh.";
        recordLog(false, "INIT", statusMessage);
        return { mode, message: statusMessage };
      }

      try {
        client = window.supabase.createClient(url, key);
        // A small read verifies that the API can be reached. A Postgres/API
        // error still proves the endpoint responded; only network failures
        // switch the app to offline mode.
        const { error } = await client.from("clubs").select("id").limit(1);

        if (error && isNetworkError(error)) {
          failure("INIT", error);
          return { mode, message: statusMessage };
        }

        mode = "supabase";
        statusMessage = error
          ? "Supabase endpoint reached, but the initial clubs query returned an error. Check table names, schema, API permissions, and RLS policies."
          : "Connected to Supabase. Reads and writes are using live PostgreSQL data.";
        recordLog(!error, "INIT", error ? error.message : statusMessage);
        return { mode, message: statusMessage };
      } catch (error) {
        client = null;
        mode = "offline";
        statusMessage =
          "Supabase could not be reached. If this is a free-plan project, it may be paused; resume it in the Supabase dashboard, then refresh this app.";
        recordLog(false, "INIT", error?.message || statusMessage);
        return { mode, message: statusMessage };
      }
    },

    getStatus() {
      return { mode, message: statusMessage, lastLog };
    },

    async getAll() {
      try {
        const db = requireClient();
        const [clubsResult, eventsResult, rsvpsResult] = await Promise.all([
          db.from("clubs").select("*").order("id", { ascending: true }),
          db.from("events").select("*").order("id", { ascending: true }),
          db.from("rsvps").select("*").order("id", { ascending: true })
        ]);

        const failed = [
          ["SELECT clubs", clubsResult],
          ["SELECT events", eventsResult],
          ["SELECT rsvps", rsvpsResult]
        ].find(([, result]) => result.error);

        if (failed) return failure(failed[0], failed[1].error);

        recordLog(true, "SELECT", "Loaded live clubs, events, and RSVPs from Supabase.");
        return {
          ok: true,
          data: {
            clubs: clubsResult.data || [],
            events: eventsResult.data || [],
            rsvps: rsvpsResult.data || []
          }
        };
      } catch (error) {
        return failure("SELECT", error);
      }
    },

    async createClub({ name, category, contact_email }) {
      try {
        return await runMutation(
          "INSERT clubs",
          requireClient()
            .from("clubs")
            .insert({ name, category, contact_email })
            .select("*")
            .single(),
          (row) => `Inserted club${row ? ` #${row.id}` : ""} in Supabase.`
        );
      } catch (error) {
        return failure("INSERT clubs", error);
      }
    },

    async renameClub(id, newName) {
      try {
        return await runMutation(
          "UPDATE clubs",
          requireClient()
            .from("clubs")
            .update({ name: newName })
            .eq("id", id)
            .select("*")
            .maybeSingle(),
          (row) => row
            ? `Updated club #${row.id} in Supabase.`
            : `No club row was returned for id ${id}.`
        );
      } catch (error) {
        return failure("UPDATE clubs", error);
      }
    },

    async deleteClub(id) {
      try {
        return await runMutation(
          "DELETE clubs",
          requireClient()
            .from("clubs")
            .delete()
            .eq("id", id)
            .select("*"),
          () => `Sent DELETE for club #${id} to PostgreSQL.`
        );
      } catch (error) {
        return failure("DELETE clubs", error);
      }
    },

    async createEvent({ club_id, title, event_date, location, capacity }) {
      const row = {
        club_id: club_id === "" || club_id === null || club_id === undefined ? null : Number(club_id),
        title,
        event_date,
        location,
        capacity: capacity === "" || capacity === null || capacity === undefined ? null : Number(capacity)
      };

      try {
        return await runMutation(
          "INSERT events",
          requireClient()
            .from("events")
            .insert(row)
            .select("*")
            .single(),
          (inserted) => `Inserted event${inserted ? ` #${inserted.id}` : ""} in Supabase.`
        );
      } catch (error) {
        return failure("INSERT events", error);
      }
    },

    async deleteEvent(id) {
      try {
        return await runMutation(
          "DELETE events",
          requireClient()
            .from("events")
            .delete()
            .eq("id", id)
            .select("*"),
          () => `Sent DELETE for event #${id} to PostgreSQL.`
        );
      } catch (error) {
        return failure("DELETE events", error);
      }
    },

    async createRsvp({ event_id, student_name, student_email }) {
      const row = {
        event_id: event_id === "" || event_id === null || event_id === undefined ? null : Number(event_id),
        student_name,
        student_email
      };

      try {
        return await runMutation(
          "INSERT rsvps",
          requireClient()
            .from("rsvps")
            .insert(row)
            .select("*")
            .single(),
          (inserted) => `Inserted RSVP${inserted ? ` #${inserted.id}` : ""} in Supabase.`
        );
      } catch (error) {
        return failure("INSERT rsvps", error);
      }
    },

    async deleteRsvp(id) {
      try {
        return await runMutation(
          "DELETE rsvps",
          requireClient()
            .from("rsvps")
            .delete()
            .eq("id", id)
            .select("*"),
          () => `Sent DELETE for RSVP #${id} to PostgreSQL.`
        );
      } catch (error) {
        return failure("DELETE rsvps", error);
      }
    },

    async getInspectorSnapshot() {
      const result = await this.getAll();
      const data = result.ok
        ? result.data
        : { clubs: [], events: [], rsvps: [] };

      return {
        mode,
        statusMessage,
        lastLog,
        syncedAt: new Date().toLocaleTimeString(),
        tables: Object.keys(TABLES).map((key) => ({
          name: TABLES[key].name,
          columns: TABLES[key].columns,
          rows: data[key] || []
        }))
      };
    }
  };
})();
