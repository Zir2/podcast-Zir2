// Schema der Datenbank - die Quelle fuer alle Tabellen.
//
// Aendern: hier anpassen, dann `npm run db:generate`. Das legt eine neue SQL-Datei
// in db/migrations/ an, die der Server beim Start einspielt. Trigger und
// Funktionen kennt Drizzle nicht - die stehen in eigenen SQL-Migrationen
// (`npm run db:generate -- --custom`).
//
// Die Eigenschaften heissen wie die Spalten (snake_case): So sehen die Zeilen in
// der API und im Backup unveraendert aus.
import { sql } from 'drizzle-orm';
import {
  bigserial, boolean, check, customType, date, foreignKey, index, integer, jsonb, pgTable,
  primaryKey, smallint, text, unique, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';

// Postgres liefert timestamptz als "2026-05-20 06:31:37.919875+00". Daraus wird
// ISO 8601 ohne Verlust der Mikrosekunden (wichtig fuer verlustfreie Backups).
export function timestamptzToIso(value: string): string {
  return value.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00');
}

const timestamptz = customType<{ data: string; driverData: string }>({
  dataType: () => 'timestamp with time zone',
  fromDriver: timestamptzToIso,
});

// numeric kommt als Text; das Studio rechnet damit (Kosten).
const decimalNumber = customType<{ data: number; driverData: string; config: { precision: number; scale: number } }>({
  dataType: (c) => `numeric(${c!.precision}, ${c!.scale})`,
  fromDriver: Number,
  toDriver: String,
});

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

export const admin_users = pgTable("admin_users", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	email: text().notNull(),
	created_at: timestamptz().default(sql`now()`),
	created_by: uuid(),
	password_hash: text(),
}, (table) => [
	uniqueIndex("admin_users_email_lower_idx").using("btree", sql`lower(email)`),
	unique("admin_users_email_key").on(table.email),
]);

export const admin_sessions = pgTable("admin_sessions", {
	token_hash: text().primaryKey().notNull(),
	admin_id: uuid().notNull(),
	created_at: timestamptz().default(sql`now()`).notNull(),
	expires_at: timestamptz().notNull(),
}, (table) => [
	index("admin_sessions_admin_id_idx").using("btree", table.admin_id.asc().nullsLast()),
	index("admin_sessions_expires_at_idx").using("btree", table.expires_at.asc().nullsLast()),
	foreignKey({
			columns: [table.admin_id],
			foreignColumns: [admin_users.id],
			name: "admin_sessions_admin_id_fkey"
		}).onDelete("cascade"),
]);

export const episodes = pgTable("episodes", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	title: text().notNull(),
	episode: integer().notNull(),
	duration: text().notNull(),
	duration_minutes: integer().notNull(),
	description: text().notNull(),
	published_date: timestamptz().notNull(),
	audio_url: text().notNull(),
	cover_image: text().notNull(),
	created_at: timestamptz().default(sql`now()`),
	guid: text(),
	rss_imported_at: timestamptz(),
	is_preview: boolean().default(false).notNull(),
	episode_url: text(),
}, (table) => [
	index("episodes_episode_idx").using("btree", table.episode.asc().nullsLast()),
	index("episodes_published_date_idx").using("btree", table.published_date.desc().nullsFirst()),
	unique("episodes_guid_key").on(table.guid),
]);

export const episode_transcriptions = pgTable("episode_transcriptions", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	episode_id: uuid().notNull(),
	transcription_text: text().notNull(),
	created_at: timestamptz().default(sql`now()`),
	updated_at: timestamptz().default(sql`now()`),
}, (table) => [
	foreignKey({
			columns: [table.episode_id],
			foreignColumns: [episodes.id],
			name: "episode_transcriptions_episode_id_fkey"
		}).onDelete("cascade"),
	unique("episode_transcriptions_episode_id_key").on(table.episode_id),
]);

export const episode_links = pgTable("episode_links", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	episode_id: uuid().notNull(),
	title: text().notNull(),
	url: text().notNull(),
	description: text().default(''),
	display_order: integer().default(0).notNull(),
	created_at: timestamptz().default(sql`now()`),
}, (table) => [
	index("episode_links_episode_id_idx").using("btree", table.episode_id.asc().nullsLast()),
	foreignKey({
			columns: [table.episode_id],
			foreignColumns: [episodes.id],
			name: "episode_links_episode_id_fkey"
		}).onDelete("cascade"),
]);

export const rss_sync_log = pgTable("rss_sync_log", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	started_at: timestamptz().default(sql`now()`).notNull(),
	completed_at: timestamptz(),
	status: text().default('running').notNull(),
	episodes_added: integer().default(0),
	episodes_updated: integer().default(0),
	episodes_total: integer().default(0),
	error_message: text(),
	created_at: timestamptz().default(sql`now()`),
}, (table) => [
	index("rss_sync_log_started_at_idx").using("btree", table.started_at.desc().nullsFirst()),
]);

export const analytics_sessions = pgTable("analytics_sessions", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	session_id: text().notNull(),
	created_at: timestamptz().default(sql`now()`).notNull(),
	last_activity: timestamptz().default(sql`now()`).notNull(),
	user_agent: text(),
	screen_width: integer(),
	screen_height: integer(),
	referrer: text(),
	consent_given: boolean().default(true).notNull(),
}, (table) => [
	index("analytics_sessions_created_at_idx").using("btree", table.created_at.desc().nullsFirst()),
	unique("analytics_sessions_session_id_key").on(table.session_id),
	check("analytics_sessions_session_id_check", sql`(length(session_id) >= 1) AND (length(session_id) <= 100)`),
]);

export const analytics_page_views = pgTable("analytics_page_views", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	session_id: text().notNull(),
	page_path: text().notNull(),
	page_title: text(),
	created_at: timestamptz().default(sql`now()`).notNull(),
	duration_seconds: integer(),
}, (table) => [
	index("analytics_page_views_created_at_idx").using("btree", table.created_at.desc().nullsFirst()),
	check("analytics_page_views_page_path_check", sql`(length(page_path) >= 1) AND (length(page_path) <= 500)`),
]);

export const analytics_events = pgTable("analytics_events", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	session_id: text().notNull(),
	event_type: text().notNull(),
	event_data: jsonb(),
	created_at: timestamptz().default(sql`now()`).notNull(),
}, (table) => [
	index("analytics_events_created_at_idx").using("btree", table.created_at.desc().nullsFirst()),
	check("analytics_events_event_type_check", sql`(length(event_type) >= 1) AND (length(event_type) <= 100)`),
]);

export const studio_topics = pgTable("studio_topics", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	episode_number: integer(),
	title: text().notNull(),
	status: text().default('vorschlag').notNull(),
	recording_date: date(),
	publish_date: date(),
	summary: text(),
	notes: text(),
	duration_minutes: integer(),
	transcript_state: text(),
	views_first_7_days: integer(),
	source: text().default('team').notNull(),
	created_at: timestamptz().default(sql`now()`).notNull(),
	updated_at: timestamptz().default(sql`now()`).notNull(),
	updated_by_email: text(),
}, (table) => [
	uniqueIndex("studio_topics_episode_number_key").using("btree", table.episode_number.asc().nullsLast()).where(sql`(episode_number IS NOT NULL)`),
	check("studio_topics_title_check", sql`length(TRIM(BOTH FROM title)) > 0`),
	check("studio_topics_status_check", sql`status = ANY (ARRAY['vorschlag'::text, 'angenommen'::text, 'in_arbeit'::text, 'veroeffentlicht'::text, 'abgelehnt'::text])`),
	check("studio_topics_duration_minutes_check", sql`(duration_minutes IS NULL) OR (duration_minutes >= 0)`),
	check("studio_topics_views_first_7_days_check", sql`(views_first_7_days IS NULL) OR (views_first_7_days >= 0)`),
	check("studio_topics_source_check", sql`source = ANY (ARRAY['team'::text, 'ki'::text, 'import'::text])`),
]);

export const studio_members = pgTable("studio_members", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	email: text().notNull(),
	name: text().notNull(),
	created_at: timestamptz().default(sql`now()`).notNull(),
}, (table) => [
	unique("studio_members_email_key").on(table.email),
]);

export const studio_topic_history = pgTable("studio_topic_history", {
	id: bigserial({ mode: "number" }).primaryKey().notNull(),
	topic_id: uuid().notNull(),
	action: text().notNull(),
	field: text(),
	old_value: text(),
	new_value: text(),
	changed_by_email: text(),
	changed_at: timestamptz().default(sql`now()`).notNull(),
}, (table) => [
	index("studio_topic_history_topic_idx").using("btree", table.topic_id.asc().nullsLast(), table.changed_at.desc().nullsFirst()),
	check("studio_topic_history_action_check", sql`action = ANY (ARRAY['angelegt'::text, 'geaendert'::text, 'geloescht'::text, 'freigabe'::text])`),
]);

export const studio_prompt_templates = pgTable("studio_prompt_templates", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	key: text().notNull(),
	name: text().notNull(),
	description: text(),
	system_prompt: text().default('').notNull(),
	user_prompt: text().default('').notNull(),
	updated_at: timestamptz().default(sql`now()`).notNull(),
	updated_by_email: text(),
}, (table) => [
	unique("studio_prompt_templates_key_key").on(table.key),
]);

export const studio_facts = pgTable("studio_facts", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	topic_id: uuid().notNull(),
	claim: text().notNull(),
	source_title: text(),
	source_url: text(),
	source_date: date(),
	status: text().default('ungeprueft').notNull(),
	checked_by_email: text(),
	checked_at: timestamptz(),
	run_id: uuid(),
	created_at: timestamptz().default(sql`now()`).notNull(),
}, (table) => [
	index("studio_facts_topic_idx").using("btree", table.topic_id.asc().nullsLast()),
	foreignKey({
			columns: [table.topic_id],
			foreignColumns: [studio_topics.id],
			name: "studio_facts_topic_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.run_id],
			foreignColumns: [studio_runs.id],
			name: "studio_facts_run_id_fkey"
		}).onDelete("set null"),
	check("studio_facts_claim_check", sql`length(TRIM(BOTH FROM claim)) > 0`),
	check("studio_facts_source_url_check", sql`(source_url IS NULL) OR (source_url = ''::text) OR (source_url ~* '^https?://'::text)`),
	check("studio_facts_status_check", sql`status = ANY (ARRAY['ungeprueft'::text, 'geprueft'::text, 'falsch'::text])`),
]);

export const studio_transcript_segments = pgTable("studio_transcript_segments", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	topic_id: uuid().notNull(),
	start_ms: integer().notNull(),
	end_ms: integer().notNull(),
	speaker: text(),
	text: text().notNull(),
	source: text().default('srt').notNull(),
	created_at: timestamptz().default(sql`now()`).notNull(),
}, (table) => [
	index("studio_segments_topic_idx").using("btree", table.topic_id.asc().nullsLast(), table.start_ms.asc().nullsLast()),
	foreignKey({
			columns: [table.topic_id],
			foreignColumns: [studio_topics.id],
			name: "studio_transcript_segments_topic_id_fkey"
		}).onDelete("cascade"),
	check("studio_transcript_segments_start_ms_check", sql`start_ms >= 0`),
	check("studio_transcript_segments_check", sql`end_ms >= start_ms`),
	check("studio_transcript_segments_source_check", sql`source = ANY (ARRAY['einzelspur'::text, 'srt'::text, 'hand'::text])`),
]);

export const studio_packages = pgTable("studio_packages", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	topic_id: uuid().notNull(),
	notebook_prompt: text(),
	guide: text(),
	run_id: uuid(),
	updated_at: timestamptz().default(sql`now()`).notNull(),
	updated_by_email: text().default(sql`NULLIF(current_setting('app.user_email'::text, true), ''::text)`),
	title_options: jsonb(),
	description: text(),
	chapters: text(),
	tags: text(),
	cut_plan: text(),
}, (table) => [
	foreignKey({
			columns: [table.topic_id],
			foreignColumns: [studio_topics.id],
			name: "studio_packages_topic_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.run_id],
			foreignColumns: [studio_runs.id],
			name: "studio_packages_run_id_fkey"
		}).onDelete("set null"),
	unique("studio_packages_topic_id_key").on(table.topic_id),
]);

export const studio_stats_daily = pgTable("studio_stats_daily", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	day: date().notNull(),
	plays: integer().default(0).notNull(),
	plays_spotify: integer(),
	downloads_other: integer(),
	listeners: integer(),
	suspicious: boolean().default(false).notNull(),
	imported_at: timestamptz().default(sql`now()`).notNull(),
}, (table) => [
	unique("studio_stats_daily_day_key").on(table.day),
	check("studio_stats_daily_listeners_check", sql`(listeners IS NULL) OR (listeners >= 0)`),
	check("studio_stats_daily_plays_check", sql`plays >= 0`),
	check("studio_stats_daily_plays_spotify_check", sql`(plays_spotify IS NULL) OR (plays_spotify >= 0)`),
	check("studio_stats_daily_downloads_other_check", sql`(downloads_other IS NULL) OR (downloads_other >= 0)`),
]);

export const studio_guests = pgTable("studio_guests", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	topic_id: uuid(),
	name: text().notNull(),
	email: text(),
	phone: text(),
	notes: text(),
	consent_status: text().default('offen').notNull(),
	consent_date: date(),
	consent_file_path: text(),
	created_at: timestamptz().default(sql`now()`).notNull(),
	updated_at: timestamptz().default(sql`now()`).notNull(),
}, (table) => [
	index("studio_guests_topic_idx").using("btree", table.topic_id.asc().nullsLast()),
	foreignKey({
			columns: [table.topic_id],
			foreignColumns: [studio_topics.id],
			name: "studio_guests_topic_id_fkey"
		}).onDelete("set null"),
	check("studio_guests_name_check", sql`length(TRIM(BOTH FROM name)) > 0`),
	check("studio_guests_consent_status_check", sql`consent_status = ANY (ARRAY['offen'::text, 'angefragt'::text, 'erteilt'::text, 'widerrufen'::text])`),
]);

export const studio_appearances = pgTable("studio_appearances", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	show_name: text().notNull(),
	topic: text(),
	contact: text(),
	status: text().default('idee').notNull(),
	appearance_date: date(),
	link: text(),
	notes: text(),
	created_at: timestamptz().default(sql`now()`).notNull(),
	updated_at: timestamptz().default(sql`now()`).notNull(),
}, () => [
	check("studio_appearances_show_name_check", sql`length(TRIM(BOTH FROM show_name)) > 0`),
	check("studio_appearances_status_check", sql`status = ANY (ARRAY['idee'::text, 'angefragt'::text, 'zugesagt'::text, 'aufgenommen'::text, 'erschienen'::text, 'abgesagt'::text])`),
	check("studio_appearances_link_check", sql`(link IS NULL) OR (link = ''::text) OR (link ~* '^https?://'::text)`),
]);

export const studio_api_tokens = pgTable("studio_api_tokens", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	name: text().notNull(),
	token_hash: text().notNull(),
	admin_id: uuid().notNull(),
	created_at: timestamptz().default(sql`now()`).notNull(),
	last_used_at: timestamptz(),
	revoked_at: timestamptz(),
}, (table) => [
	index("studio_api_tokens_admin_idx").using("btree", table.admin_id.asc().nullsLast()),
	foreignKey({
			columns: [table.admin_id],
			foreignColumns: [admin_users.id],
			name: "studio_api_tokens_admin_id_fkey"
		}).onDelete("cascade"),
	unique("studio_api_tokens_token_hash_key").on(table.token_hash),
	check("studio_api_tokens_name_check", sql`(length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 100)`),
]);

export const studio_files = pgTable("studio_files", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	bucket: text().notNull(),
	path: text().notNull(),
	topic_id: uuid(),
	guest_id: uuid(),
	content_type: text().notNull(),
	size_bytes: integer().notNull(),
	data: bytea().notNull(),
	created_by_email: text().default(sql`NULLIF(current_setting('app.user_email'::text, true), ''::text)`),
	created_at: timestamptz().default(sql`now()`).notNull(),
}, (table) => [
	index("studio_files_guest_idx").using("btree", table.guest_id.asc().nullsLast()),
	index("studio_files_topic_idx").using("btree", table.topic_id.asc().nullsLast()),
	unique("studio_files_bucket_path_key").on(table.bucket, table.path),
	check("studio_files_bucket_check", sql`bucket = 'studio-einwilligungen'::text`),
	check("studio_files_path_check", sql`(length(path) >= 1) AND (length(path) <= 400)`),
	check("studio_files_content_type_check", sql`content_type = ANY (ARRAY['application/pdf'::text, 'image/jpeg'::text, 'image/png'::text])`),
	check("studio_files_size_bytes_check", sql`(size_bytes >= 1) AND (size_bytes <= 10485760)`),
]);

export const studio_guest_consent_log = pgTable("studio_guest_consent_log", {
	id: bigserial({ mode: "number" }).primaryKey().notNull(),
	guest_id: uuid().notNull(),
	action: text().notNull(),
	old_status: text(),
	new_status: text(),
	changed_by_email: text(),
	changed_at: timestamptz().default(sql`now()`).notNull(),
}, (table) => [
	index("studio_guest_consent_log_guest_idx").using("btree", table.guest_id.asc().nullsLast(), table.changed_at.asc().nullsLast()),
	foreignKey({
			columns: [table.guest_id],
			foreignColumns: [studio_guests.id],
			name: "studio_guest_consent_log_guest_id_fkey"
		}).onDelete("cascade"),
	check("studio_guest_consent_log_action_check", sql`action = ANY (ARRAY['status'::text, 'formular'::text, 'formular_entfernt'::text])`),
]);

export const studio_clips = pgTable("studio_clips", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	topic_id: uuid().notNull(),
	kind: text(),
	start_ms: integer(),
	end_ms: integer(),
	hook: text(),
	headline: text(),
	quote: text(),
	quote_verified: boolean().default(false).notNull(),
	reason: text(),
	outro: text(),
	status: text().default('vorschlag').notNull(),
	video_prompt: text(),
	run_id: uuid(),
	created_at: timestamptz().default(sql`now()`).notNull(),
	video_url: text(),
}, (table) => [
	index("studio_clips_topic_idx").using("btree", table.topic_id.asc().nullsLast()),
	foreignKey({
			columns: [table.topic_id],
			foreignColumns: [studio_topics.id],
			name: "studio_clips_topic_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.run_id],
			foreignColumns: [studio_runs.id],
			name: "studio_clips_run_id_fkey"
		}).onDelete("set null"),
	check("studio_clips_start_ms_check", sql`(start_ms IS NULL) OR (start_ms >= 0)`),
	check("studio_clips_check", sql`(end_ms IS NULL) OR (start_ms IS NULL) OR (end_ms >= start_ms)`),
	check("studio_clips_status_check", sql`status = ANY (ARRAY['vorschlag'::text, 'freigegeben'::text, 'verworfen'::text])`),
	check("studio_clips_video_url_check", sql`(video_url IS NULL) OR (video_url = ''::text) OR (video_url ~* '^https?://'::text)`),
]);

export const studio_ai_settings = pgTable("studio_ai_settings", {
	id: smallint().default(1).primaryKey().notNull(),
	model: text().default('').notNull(),
	monthly_limit_usd: decimalNumber({ precision: 8, scale: 2 }).default(sql`10`).notNull(),
	web_search: boolean().default(false).notNull(),
	updated_at: timestamptz().default(sql`now()`).notNull(),
	updated_by_email: text(),
	active_platforms: text().array().default(sql`ARRAY['tiktok'::text, 'instagram'::text, 'facebook'::text]`).notNull(),
	notify_email: boolean().default(false).notNull(),
	cloud_folder_url: text(),
}, () => [
	check("studio_ai_settings_id_check", sql`id = 1`),
	check("studio_ai_settings_monthly_limit_usd_check", sql`monthly_limit_usd >= (0)::numeric`),
	check("studio_ai_settings_cloud_folder_url_check", sql`(cloud_folder_url IS NULL) OR (cloud_folder_url = ''::text) OR (cloud_folder_url ~* '^https?://'::text)`),
]);

export const studio_runs = pgTable("studio_runs", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	kind: text().notNull(),
	topic_id: uuid(),
	mode: text().notNull(),
	status: text().default('offen').notNull(),
	system_prompt: text().default('').notNull(),
	prompt: text().notNull(),
	result: text(),
	citations: jsonb(),
	model: text(),
	web_search: boolean().default(false).notNull(),
	cost_usd: decimalNumber({ precision: 10, scale: 6 }),
	tokens_in: integer(),
	tokens_out: integer(),
	error: text(),
	created_by_email: text().default(sql`NULLIF(current_setting('app.user_email'::text, true), ''::text)`),
	created_at: timestamptz().default(sql`now()`).notNull(),
	finished_at: timestamptz(),
}, (table) => [
	index("studio_runs_created_at_idx").using("btree", table.created_at.asc().nullsLast()),
	index("studio_runs_topic_idx").using("btree", table.topic_id.asc().nullsLast()),
	foreignKey({
			columns: [table.topic_id],
			foreignColumns: [studio_topics.id],
			name: "studio_runs_topic_id_fkey"
		}).onDelete("set null"),
	check("studio_runs_mode_check", sql`mode = ANY (ARRAY['server'::text, 'lokal'::text])`),
	check("studio_runs_status_check", sql`status = ANY (ARRAY['offen'::text, 'laeuft'::text, 'fertig'::text, 'fehler'::text])`),
	check("studio_runs_kind_check", sql`kind = ANY (ARRAY['paket'::text, 'themen'::text, 'shownotes'::text, 'clips'::text, 'social'::text, 'stimmprofil'::text, 'nachbereitung'::text])`),
]);

export const studio_guides = pgTable("studio_guides", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	topic_id: uuid().notNull(),
	member_id: uuid().notNull(),
	guide: text().default('').notNull(),
	run_id: uuid(),
	updated_at: timestamptz().default(sql`now()`).notNull(),
	updated_by_email: text().default(sql`NULLIF(current_setting('app.user_email'::text, true), ''::text)`),
}, (table) => [
	foreignKey({
			columns: [table.topic_id],
			foreignColumns: [studio_topics.id],
			name: "studio_guides_topic_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.member_id],
			foreignColumns: [studio_members.id],
			name: "studio_guides_member_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.run_id],
			foreignColumns: [studio_runs.id],
			name: "studio_guides_run_id_fkey"
		}).onDelete("set null"),
	unique("studio_guides_topic_id_member_id_key").on(table.topic_id, table.member_id),
]);

export const studio_social_posts = pgTable("studio_social_posts", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	topic_id: uuid().notNull(),
	clip_id: uuid(),
	platform: text().notNull(),
	scheduled_date: date(),
	hook: text(),
	body: text().default('').notNull(),
	hashtags: text(),
	status: text().default('entwurf').notNull(),
	run_id: uuid(),
	created_at: timestamptz().default(sql`now()`).notNull(),
	updated_at: timestamptz().default(sql`now()`).notNull(),
	views: integer(),
	published_url: text(),
	handoff_target: text(),
	handoff_ref: text(),
	handoff_at: timestamptz(),
	handoff_note: text(),
}, (table) => [
	index("studio_social_posts_schedule_idx").using("btree", table.scheduled_date.asc().nullsLast(), table.status.asc().nullsLast()),
	index("studio_social_posts_topic_idx").using("btree", table.topic_id.asc().nullsLast(), table.scheduled_date.asc().nullsLast()),
	foreignKey({
			columns: [table.topic_id],
			foreignColumns: [studio_topics.id],
			name: "studio_social_posts_topic_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.clip_id],
			foreignColumns: [studio_clips.id],
			name: "studio_social_posts_clip_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.run_id],
			foreignColumns: [studio_runs.id],
			name: "studio_social_posts_run_id_fkey"
		}).onDelete("set null"),
	check("studio_social_posts_status_check", sql`status = ANY (ARRAY['entwurf'::text, 'geplant'::text, 'veroeffentlicht'::text])`),
	check("studio_social_posts_views_check", sql`(views IS NULL) OR (views >= 0)`),
	check("studio_social_posts_published_url_check", sql`(published_url IS NULL) OR (published_url = ''::text) OR (published_url ~* '^https?://'::text)`),
	check("studio_social_posts_platform_check", sql`platform = ANY (ARRAY['tiktok'::text, 'instagram'::text, 'facebook'::text, 'youtube_shorts'::text, 'linkedin'::text, 'x'::text])`),
]);

export const studio_ai_models = pgTable("studio_ai_models", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	model_id: text().notNull(),
	label: text().notNull(),
	context_tokens: integer(),
	// true: beim Hinzufuegen ausdruecklich als kostenpflichtig bestaetigt
	paid: boolean().default(false).notNull(),
	added_by_email: text(),
	created_at: timestamptz().default(sql`now()`).notNull(),
}, (table) => [
	unique("studio_ai_models_model_id_key").on(table.model_id),
]);

export const studio_ai_usage = pgTable("studio_ai_usage", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	day: date().notNull(),
	requests: integer().default(0).notNull(),
}, (table) => [
	unique("studio_ai_usage_day_key").on(table.day),
]);

export const studio_approvals = pgTable("studio_approvals", {
	topic_id: uuid().notNull(),
	member_id: uuid().notNull(),
	color: text().notNull(),
	comment: text(),
	updated_at: timestamptz().default(sql`now()`).notNull(),
	id: uuid().defaultRandom().notNull(),
}, (table) => [
	uniqueIndex("studio_approvals_id_key").using("btree", table.id.asc().nullsLast()),
	foreignKey({
			columns: [table.topic_id],
			foreignColumns: [studio_topics.id],
			name: "studio_approvals_topic_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.member_id],
			foreignColumns: [studio_members.id],
			name: "studio_approvals_member_id_fkey"
		}).onDelete("cascade"),
	primaryKey({ columns: [table.topic_id, table.member_id], name: "studio_approvals_pkey"}),
	check("studio_approvals_color_check", sql`color = ANY (ARRAY['gruen'::text, 'gelb'::text, 'rot'::text])`),
	check("studio_approvals_comment_required", sql`(color = 'gruen'::text) OR (length(TRIM(BOTH FROM COALESCE(comment, ''::text))) > 0)`),
]);
