CREATE TABLE "admin_sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"admin_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "admin_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"created_by" uuid,
	"password_hash" text,
	CONSTRAINT "admin_users_email_key" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "analytics_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" text NOT NULL,
	"event_type" text NOT NULL,
	"event_data" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "analytics_events_event_type_check" CHECK ((length(event_type) >= 1) AND (length(event_type) <= 100))
);
--> statement-breakpoint
CREATE TABLE "analytics_page_views" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" text NOT NULL,
	"page_path" text NOT NULL,
	"page_title" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"duration_seconds" integer,
	CONSTRAINT "analytics_page_views_page_path_check" CHECK ((length(page_path) >= 1) AND (length(page_path) <= 500))
);
--> statement-breakpoint
CREATE TABLE "analytics_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_activity" timestamp with time zone DEFAULT now() NOT NULL,
	"user_agent" text,
	"screen_width" integer,
	"screen_height" integer,
	"referrer" text,
	"consent_given" boolean DEFAULT true NOT NULL,
	CONSTRAINT "analytics_sessions_session_id_key" UNIQUE("session_id"),
	CONSTRAINT "analytics_sessions_session_id_check" CHECK ((length(session_id) >= 1) AND (length(session_id) <= 100))
);
--> statement-breakpoint
CREATE TABLE "episode_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"episode_id" uuid NOT NULL,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"description" text DEFAULT '',
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "episode_transcriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"episode_id" uuid NOT NULL,
	"transcription_text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"updated_at" timestamp with time zone DEFAULT now(),
	CONSTRAINT "episode_transcriptions_episode_id_key" UNIQUE("episode_id")
);
--> statement-breakpoint
CREATE TABLE "episodes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"episode" integer NOT NULL,
	"duration" text NOT NULL,
	"duration_minutes" integer NOT NULL,
	"description" text NOT NULL,
	"published_date" timestamp with time zone NOT NULL,
	"audio_url" text NOT NULL,
	"cover_image" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now(),
	"guid" text,
	"rss_imported_at" timestamp with time zone,
	"is_preview" boolean DEFAULT false NOT NULL,
	"episode_url" text,
	CONSTRAINT "episodes_guid_key" UNIQUE("guid")
);
--> statement-breakpoint
CREATE TABLE "rss_sync_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"status" text DEFAULT 'running' NOT NULL,
	"episodes_added" integer DEFAULT 0,
	"episodes_updated" integer DEFAULT 0,
	"episodes_total" integer DEFAULT 0,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "studio_ai_models" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"model_id" text NOT NULL,
	"label" text NOT NULL,
	"context_tokens" integer,
	"added_by_email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "studio_ai_models_model_id_key" UNIQUE("model_id")
);
--> statement-breakpoint
CREATE TABLE "studio_ai_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"model" text DEFAULT '' NOT NULL,
	"monthly_limit_usd" numeric(8, 2) DEFAULT 10 NOT NULL,
	"web_search" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_email" text,
	"active_platforms" text[] DEFAULT ARRAY['tiktok'::text, 'instagram'::text, 'facebook'::text] NOT NULL,
	"notify_email" boolean DEFAULT false NOT NULL,
	"cloud_folder_url" text,
	CONSTRAINT "studio_ai_settings_id_check" CHECK (id = 1),
	CONSTRAINT "studio_ai_settings_monthly_limit_usd_check" CHECK (monthly_limit_usd >= (0)::numeric),
	CONSTRAINT "studio_ai_settings_cloud_folder_url_check" CHECK ((cloud_folder_url IS NULL) OR (cloud_folder_url = ''::text) OR (cloud_folder_url ~* '^https?://'::text))
);
--> statement-breakpoint
CREATE TABLE "studio_ai_usage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"day" date NOT NULL,
	"requests" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "studio_ai_usage_day_key" UNIQUE("day")
);
--> statement-breakpoint
CREATE TABLE "studio_api_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"admin_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "studio_api_tokens_token_hash_key" UNIQUE("token_hash"),
	CONSTRAINT "studio_api_tokens_name_check" CHECK ((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 100))
);
--> statement-breakpoint
CREATE TABLE "studio_appearances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"show_name" text NOT NULL,
	"topic" text,
	"contact" text,
	"status" text DEFAULT 'idee' NOT NULL,
	"appearance_date" date,
	"link" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "studio_appearances_show_name_check" CHECK (length(TRIM(BOTH FROM show_name)) > 0),
	CONSTRAINT "studio_appearances_status_check" CHECK (status = ANY (ARRAY['idee'::text, 'angefragt'::text, 'zugesagt'::text, 'aufgenommen'::text, 'erschienen'::text, 'abgesagt'::text])),
	CONSTRAINT "studio_appearances_link_check" CHECK ((link IS NULL) OR (link = ''::text) OR (link ~* '^https?://'::text))
);
--> statement-breakpoint
CREATE TABLE "studio_approvals" (
	"topic_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"color" text NOT NULL,
	"comment" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	CONSTRAINT "studio_approvals_pkey" PRIMARY KEY("topic_id","member_id"),
	CONSTRAINT "studio_approvals_color_check" CHECK (color = ANY (ARRAY['gruen'::text, 'gelb'::text, 'rot'::text])),
	CONSTRAINT "studio_approvals_comment_required" CHECK ((color = 'gruen'::text) OR (length(TRIM(BOTH FROM COALESCE(comment, ''::text))) > 0))
);
--> statement-breakpoint
CREATE TABLE "studio_clips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"topic_id" uuid NOT NULL,
	"kind" text,
	"start_ms" integer,
	"end_ms" integer,
	"hook" text,
	"headline" text,
	"quote" text,
	"quote_verified" boolean DEFAULT false NOT NULL,
	"reason" text,
	"outro" text,
	"status" text DEFAULT 'vorschlag' NOT NULL,
	"video_prompt" text,
	"run_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"video_url" text,
	CONSTRAINT "studio_clips_start_ms_check" CHECK ((start_ms IS NULL) OR (start_ms >= 0)),
	CONSTRAINT "studio_clips_check" CHECK ((end_ms IS NULL) OR (start_ms IS NULL) OR (end_ms >= start_ms)),
	CONSTRAINT "studio_clips_status_check" CHECK (status = ANY (ARRAY['vorschlag'::text, 'freigegeben'::text, 'verworfen'::text])),
	CONSTRAINT "studio_clips_video_url_check" CHECK ((video_url IS NULL) OR (video_url = ''::text) OR (video_url ~* '^https?://'::text))
);
--> statement-breakpoint
CREATE TABLE "studio_facts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"topic_id" uuid NOT NULL,
	"claim" text NOT NULL,
	"source_title" text,
	"source_url" text,
	"source_date" date,
	"status" text DEFAULT 'ungeprueft' NOT NULL,
	"checked_by_email" text,
	"checked_at" timestamp with time zone,
	"run_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "studio_facts_claim_check" CHECK (length(TRIM(BOTH FROM claim)) > 0),
	CONSTRAINT "studio_facts_source_url_check" CHECK ((source_url IS NULL) OR (source_url = ''::text) OR (source_url ~* '^https?://'::text)),
	CONSTRAINT "studio_facts_status_check" CHECK (status = ANY (ARRAY['ungeprueft'::text, 'geprueft'::text, 'falsch'::text]))
);
--> statement-breakpoint
CREATE TABLE "studio_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bucket" text NOT NULL,
	"path" text NOT NULL,
	"topic_id" uuid,
	"guest_id" uuid,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"created_by_email" text DEFAULT NULLIF(current_setting('app.user_email'::text, true), ''::text),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "studio_files_bucket_path_key" UNIQUE("bucket","path"),
	CONSTRAINT "studio_files_bucket_check" CHECK (bucket = 'studio-einwilligungen'::text),
	CONSTRAINT "studio_files_path_check" CHECK ((length(path) >= 1) AND (length(path) <= 400)),
	CONSTRAINT "studio_files_content_type_check" CHECK (content_type = ANY (ARRAY['application/pdf'::text, 'image/jpeg'::text, 'image/png'::text])),
	CONSTRAINT "studio_files_size_bytes_check" CHECK ((size_bytes >= 1) AND (size_bytes <= 10485760))
);
--> statement-breakpoint
CREATE TABLE "studio_guest_consent_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"guest_id" uuid NOT NULL,
	"action" text NOT NULL,
	"old_status" text,
	"new_status" text,
	"changed_by_email" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "studio_guest_consent_log_action_check" CHECK (action = ANY (ARRAY['status'::text, 'formular'::text, 'formular_entfernt'::text]))
);
--> statement-breakpoint
CREATE TABLE "studio_guests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"topic_id" uuid,
	"name" text NOT NULL,
	"email" text,
	"phone" text,
	"notes" text,
	"consent_status" text DEFAULT 'offen' NOT NULL,
	"consent_date" date,
	"consent_file_path" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "studio_guests_name_check" CHECK (length(TRIM(BOTH FROM name)) > 0),
	CONSTRAINT "studio_guests_consent_status_check" CHECK (consent_status = ANY (ARRAY['offen'::text, 'angefragt'::text, 'erteilt'::text, 'widerrufen'::text]))
);
--> statement-breakpoint
CREATE TABLE "studio_guides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"topic_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"guide" text DEFAULT '' NOT NULL,
	"run_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_email" text DEFAULT NULLIF(current_setting('app.user_email'::text, true), ''::text),
	CONSTRAINT "studio_guides_topic_id_member_id_key" UNIQUE("topic_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "studio_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "studio_members_email_key" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "studio_packages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"topic_id" uuid NOT NULL,
	"notebook_prompt" text,
	"guide" text,
	"run_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_email" text DEFAULT NULLIF(current_setting('app.user_email'::text, true), ''::text),
	"title_options" jsonb,
	"description" text,
	"chapters" text,
	"tags" text,
	"cut_plan" text,
	CONSTRAINT "studio_packages_topic_id_key" UNIQUE("topic_id")
);
--> statement-breakpoint
CREATE TABLE "studio_prompt_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"system_prompt" text DEFAULT '' NOT NULL,
	"user_prompt" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_email" text,
	CONSTRAINT "studio_prompt_templates_key_key" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "studio_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"topic_id" uuid,
	"mode" text NOT NULL,
	"status" text DEFAULT 'offen' NOT NULL,
	"system_prompt" text DEFAULT '' NOT NULL,
	"prompt" text NOT NULL,
	"result" text,
	"citations" jsonb,
	"model" text,
	"web_search" boolean DEFAULT false NOT NULL,
	"cost_usd" numeric(10, 6),
	"tokens_in" integer,
	"tokens_out" integer,
	"error" text,
	"created_by_email" text DEFAULT NULLIF(current_setting('app.user_email'::text, true), ''::text),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "studio_runs_mode_check" CHECK (mode = ANY (ARRAY['server'::text, 'lokal'::text])),
	CONSTRAINT "studio_runs_status_check" CHECK (status = ANY (ARRAY['offen'::text, 'laeuft'::text, 'fertig'::text, 'fehler'::text])),
	CONSTRAINT "studio_runs_kind_check" CHECK (kind = ANY (ARRAY['paket'::text, 'themen'::text, 'shownotes'::text, 'clips'::text, 'social'::text, 'stimmprofil'::text, 'nachbereitung'::text]))
);
--> statement-breakpoint
CREATE TABLE "studio_social_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"topic_id" uuid NOT NULL,
	"clip_id" uuid,
	"platform" text NOT NULL,
	"scheduled_date" date,
	"hook" text,
	"body" text DEFAULT '' NOT NULL,
	"hashtags" text,
	"status" text DEFAULT 'entwurf' NOT NULL,
	"run_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"views" integer,
	"published_url" text,
	"handoff_target" text,
	"handoff_ref" text,
	"handoff_at" timestamp with time zone,
	"handoff_note" text,
	CONSTRAINT "studio_social_posts_status_check" CHECK (status = ANY (ARRAY['entwurf'::text, 'geplant'::text, 'veroeffentlicht'::text])),
	CONSTRAINT "studio_social_posts_views_check" CHECK ((views IS NULL) OR (views >= 0)),
	CONSTRAINT "studio_social_posts_published_url_check" CHECK ((published_url IS NULL) OR (published_url = ''::text) OR (published_url ~* '^https?://'::text)),
	CONSTRAINT "studio_social_posts_platform_check" CHECK (platform = ANY (ARRAY['tiktok'::text, 'instagram'::text, 'facebook'::text, 'youtube_shorts'::text, 'linkedin'::text, 'x'::text]))
);
--> statement-breakpoint
CREATE TABLE "studio_stats_daily" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"day" date NOT NULL,
	"plays" integer DEFAULT 0 NOT NULL,
	"plays_spotify" integer,
	"downloads_other" integer,
	"listeners" integer,
	"suspicious" boolean DEFAULT false NOT NULL,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "studio_stats_daily_day_key" UNIQUE("day"),
	CONSTRAINT "studio_stats_daily_listeners_check" CHECK ((listeners IS NULL) OR (listeners >= 0)),
	CONSTRAINT "studio_stats_daily_plays_check" CHECK (plays >= 0),
	CONSTRAINT "studio_stats_daily_plays_spotify_check" CHECK ((plays_spotify IS NULL) OR (plays_spotify >= 0)),
	CONSTRAINT "studio_stats_daily_downloads_other_check" CHECK ((downloads_other IS NULL) OR (downloads_other >= 0))
);
--> statement-breakpoint
CREATE TABLE "studio_topic_history" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"topic_id" uuid NOT NULL,
	"action" text NOT NULL,
	"field" text,
	"old_value" text,
	"new_value" text,
	"changed_by_email" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "studio_topic_history_action_check" CHECK (action = ANY (ARRAY['angelegt'::text, 'geaendert'::text, 'geloescht'::text, 'freigabe'::text]))
);
--> statement-breakpoint
CREATE TABLE "studio_topics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"episode_number" integer,
	"title" text NOT NULL,
	"status" text DEFAULT 'vorschlag' NOT NULL,
	"recording_date" date,
	"publish_date" date,
	"summary" text,
	"notes" text,
	"duration_minutes" integer,
	"transcript_state" text,
	"views_first_7_days" integer,
	"source" text DEFAULT 'team' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_email" text,
	CONSTRAINT "studio_topics_title_check" CHECK (length(TRIM(BOTH FROM title)) > 0),
	CONSTRAINT "studio_topics_status_check" CHECK (status = ANY (ARRAY['vorschlag'::text, 'angenommen'::text, 'in_arbeit'::text, 'veroeffentlicht'::text, 'abgelehnt'::text])),
	CONSTRAINT "studio_topics_duration_minutes_check" CHECK ((duration_minutes IS NULL) OR (duration_minutes >= 0)),
	CONSTRAINT "studio_topics_views_first_7_days_check" CHECK ((views_first_7_days IS NULL) OR (views_first_7_days >= 0)),
	CONSTRAINT "studio_topics_source_check" CHECK (source = ANY (ARRAY['team'::text, 'ki'::text, 'import'::text]))
);
--> statement-breakpoint
CREATE TABLE "studio_transcript_segments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"topic_id" uuid NOT NULL,
	"start_ms" integer NOT NULL,
	"end_ms" integer NOT NULL,
	"speaker" text,
	"text" text NOT NULL,
	"source" text DEFAULT 'srt' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "studio_transcript_segments_start_ms_check" CHECK (start_ms >= 0),
	CONSTRAINT "studio_transcript_segments_check" CHECK (end_ms >= start_ms),
	CONSTRAINT "studio_transcript_segments_source_check" CHECK (source = ANY (ARRAY['einzelspur'::text, 'srt'::text, 'hand'::text]))
);
--> statement-breakpoint
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "public"."admin_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "episode_links" ADD CONSTRAINT "episode_links_episode_id_fkey" FOREIGN KEY ("episode_id") REFERENCES "public"."episodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "episode_transcriptions" ADD CONSTRAINT "episode_transcriptions_episode_id_fkey" FOREIGN KEY ("episode_id") REFERENCES "public"."episodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_api_tokens" ADD CONSTRAINT "studio_api_tokens_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "public"."admin_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_approvals" ADD CONSTRAINT "studio_approvals_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "public"."studio_topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_approvals" ADD CONSTRAINT "studio_approvals_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "public"."studio_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_clips" ADD CONSTRAINT "studio_clips_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "public"."studio_topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_clips" ADD CONSTRAINT "studio_clips_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "public"."studio_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_facts" ADD CONSTRAINT "studio_facts_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "public"."studio_topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_facts" ADD CONSTRAINT "studio_facts_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "public"."studio_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_guest_consent_log" ADD CONSTRAINT "studio_guest_consent_log_guest_id_fkey" FOREIGN KEY ("guest_id") REFERENCES "public"."studio_guests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_guests" ADD CONSTRAINT "studio_guests_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "public"."studio_topics"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_guides" ADD CONSTRAINT "studio_guides_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "public"."studio_topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_guides" ADD CONSTRAINT "studio_guides_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "public"."studio_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_guides" ADD CONSTRAINT "studio_guides_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "public"."studio_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_packages" ADD CONSTRAINT "studio_packages_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "public"."studio_topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_packages" ADD CONSTRAINT "studio_packages_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "public"."studio_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_runs" ADD CONSTRAINT "studio_runs_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "public"."studio_topics"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_social_posts" ADD CONSTRAINT "studio_social_posts_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "public"."studio_topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_social_posts" ADD CONSTRAINT "studio_social_posts_clip_id_fkey" FOREIGN KEY ("clip_id") REFERENCES "public"."studio_clips"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_social_posts" ADD CONSTRAINT "studio_social_posts_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "public"."studio_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "studio_transcript_segments" ADD CONSTRAINT "studio_transcript_segments_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "public"."studio_topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_sessions_admin_id_idx" ON "admin_sessions" USING btree ("admin_id");--> statement-breakpoint
CREATE INDEX "admin_sessions_expires_at_idx" ON "admin_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "admin_users_email_lower_idx" ON "admin_users" USING btree (lower(email));--> statement-breakpoint
CREATE INDEX "analytics_events_created_at_idx" ON "analytics_events" USING btree ("created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "analytics_page_views_created_at_idx" ON "analytics_page_views" USING btree ("created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "analytics_sessions_created_at_idx" ON "analytics_sessions" USING btree ("created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "episode_links_episode_id_idx" ON "episode_links" USING btree ("episode_id");--> statement-breakpoint
CREATE INDEX "episodes_episode_idx" ON "episodes" USING btree ("episode");--> statement-breakpoint
CREATE INDEX "episodes_published_date_idx" ON "episodes" USING btree ("published_date" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "rss_sync_log_started_at_idx" ON "rss_sync_log" USING btree ("started_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "studio_api_tokens_admin_idx" ON "studio_api_tokens" USING btree ("admin_id");--> statement-breakpoint
CREATE UNIQUE INDEX "studio_approvals_id_key" ON "studio_approvals" USING btree ("id");--> statement-breakpoint
CREATE INDEX "studio_clips_topic_idx" ON "studio_clips" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "studio_facts_topic_idx" ON "studio_facts" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "studio_files_guest_idx" ON "studio_files" USING btree ("guest_id");--> statement-breakpoint
CREATE INDEX "studio_files_topic_idx" ON "studio_files" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "studio_guest_consent_log_guest_idx" ON "studio_guest_consent_log" USING btree ("guest_id","changed_at");--> statement-breakpoint
CREATE INDEX "studio_guests_topic_idx" ON "studio_guests" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "studio_runs_created_at_idx" ON "studio_runs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "studio_runs_topic_idx" ON "studio_runs" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "studio_social_posts_schedule_idx" ON "studio_social_posts" USING btree ("scheduled_date","status");--> statement-breakpoint
CREATE INDEX "studio_social_posts_topic_idx" ON "studio_social_posts" USING btree ("topic_id","scheduled_date");--> statement-breakpoint
CREATE INDEX "studio_topic_history_topic_idx" ON "studio_topic_history" USING btree ("topic_id","changed_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE UNIQUE INDEX "studio_topics_episode_number_key" ON "studio_topics" USING btree ("episode_number") WHERE (episode_number IS NOT NULL);--> statement-breakpoint
CREATE INDEX "studio_segments_topic_idx" ON "studio_transcript_segments" USING btree ("topic_id","start_ms");