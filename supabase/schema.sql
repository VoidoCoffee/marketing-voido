-- ============================================================================
-- VOIDO COFFEE ROASTER — MARKETING ERP DATABASE SCHEMA (SUPABASE / POSTGRESQL)
-- Phiên bản v5: Thêm Thành viên tùy chỉnh + Set KPI riêng độc lập + Task phát sinh
-- Kỳ theo dõi: 12/2026 - 12/2027 | Trần KPI: 150% | Phân quyền RBAC
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Gỡ tạm toàn bộ Views phụ thuộc ngay từ đầu trước khi nâng cấp cột (sẽ tạo lại ở Mục 4, không mất dữ liệu bảng)
DROP VIEW IF EXISTS public.v_marketing_executive_dashboard CASCADE;
DROP VIEW IF EXISTS public.v_role_monthly_summary CASCADE;
DROP VIEW IF EXISTS public.v_kpi_monthly_scorecard CASCADE;
DROP VIEW IF EXISTS public.v_monthly_raw_metrics CASCADE;

-- ============================================================================
-- 1. BẢNG DANH MỤC CHỨC DANH, DANH BẠ THÀNH VIÊN, HỒ SƠ & KỲ BÁO CÁO
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.job_roles (
    code VARCHAR(50) PRIMARY KEY,
    title VARCHAR(100) NOT NULL,
    employment_type VARCHAR(30) NOT NULL CHECK (employment_type IN ('full_time', 'collaborator', 'manager')),
    description TEXT,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INT NOT NULL DEFAULT 10,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.job_roles ADD COLUMN IF NOT EXISTS is_system BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.job_roles ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 10;

-- Danh bạ thành viên/email gắn với từng chức danh (Cho phép Manager thêm/bớt trước khi user tạo Auth)
CREATE TABLE IF NOT EXISTS public.team_members (
    email VARCHAR(150) PRIMARY KEY,
    role_code VARCHAR(50) NOT NULL REFERENCES public.job_roles(code) ON DELETE CASCADE,
    display_title VARCHAR(120) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    role_code VARCHAR(50) NOT NULL REFERENCES public.job_roles(code) ON DELETE CASCADE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.reporting_periods (
    period_month DATE PRIMARY KEY CHECK (EXTRACT(DAY FROM period_month) = 1),
    period_label VARCHAR(7) GENERATED ALWAYS AS (
        LPAD(EXTRACT(MONTH FROM period_month)::INT::TEXT, 2, '0') || '/' || EXTRACT(YEAR FROM period_month)::INT::TEXT
    ) STORED,
    is_locked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.task_catalog (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    role_code VARCHAR(50) NOT NULL REFERENCES public.job_roles(code) ON DELETE CASCADE,
    catalog_type VARCHAR(30) NOT NULL CHECK (catalog_type IN ('task_type', 'channel')),
    name VARCHAR(150) NOT NULL,
    kpi_metric_code VARCHAR(60),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INT NOT NULL DEFAULT 10,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (role_code, catalog_type, name)
);

-- ============================================================================
-- 2. CẤU HÌNH TIÊU CHÍ & CHỈ TIÊU KPI RIÊNG TỪNG THÀNH VIÊN / CHỨC DANH
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.kpi_definitions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    role_code VARCHAR(50) NOT NULL REFERENCES public.job_roles(code) ON DELETE CASCADE,
    metric_code VARCHAR(80) UNIQUE NOT NULL,
    metric_name VARCHAR(200) NOT NULL,
    unit VARCHAR(30) NOT NULL,
    weight NUMERIC(5,4) NOT NULL CHECK (weight > 0 AND weight <= 1),
    direction VARCHAR(20) NOT NULL DEFAULT 'higher_is_better'
        CHECK (direction IN ('higher_is_better', 'lower_is_better')),
    max_cap_ratio NUMERIC(4,2) NOT NULL DEFAULT 1.50,
    sort_order INT NOT NULL DEFAULT 1,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.kpi_definitions ALTER COLUMN metric_code TYPE VARCHAR(80);

CREATE TABLE IF NOT EXISTS public.kpi_monthly_targets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    period_month DATE NOT NULL REFERENCES public.reporting_periods(period_month) ON DELETE CASCADE,
    kpi_id UUID NOT NULL REFERENCES public.kpi_definitions(id) ON DELETE CASCADE,
    target_value NUMERIC(18,4) NOT NULL CHECK (target_value > 0),
    updated_by UUID REFERENCES public.profiles(id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (period_month, kpi_id)
);

-- ============================================================================
-- 3. BẢNG NHẬT KÝ TASK (3 BỘ PHẬN CỐT LÕI + BẢNG ĐA NĂNG CHO THÀNH VIÊN MỚI)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.content_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    created_by UUID REFERENCES public.profiles(id),
    publish_date DATE NOT NULL,
    period_month DATE GENERATED ALWAYS AS (
        MAKE_DATE(EXTRACT(YEAR FROM publish_date)::INT, EXTRACT(MONTH FROM publish_date)::INT, 1)
    ) STORED,
    task_category VARCHAR(150) NOT NULL,
    kpi_metric_code VARCHAR(80),
    title TEXT NOT NULL,
    channel VARCHAR(100) NOT NULL,
    target_quantity INT NOT NULL DEFAULT 1 CHECK (target_quantity >= 1),
    quantity INT NOT NULL DEFAULT 1 CHECK (quantity >= 0),
    adhoc_weight_pct NUMERIC(6,2) NOT NULL DEFAULT 5.0 CHECK (adhoc_weight_pct >= 0 AND adhoc_weight_pct <= 100),
    views_or_interactions BIGINT NOT NULL DEFAULT 0 CHECK (views_or_interactions >= 0),
    priority VARCHAR(20) NOT NULL DEFAULT 'Trung bình',
    deadline_date DATE,
    status VARCHAR(40) NOT NULL DEFAULT 'Đã đăng',
    post_url TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.video_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    created_by UUID REFERENCES public.profiles(id),
    delivery_date DATE NOT NULL,
    period_month DATE GENERATED ALWAYS AS (
        MAKE_DATE(EXTRACT(YEAR FROM delivery_date)::INT, EXTRACT(MONTH FROM delivery_date)::INT, 1)
    ) STORED,
    task_category VARCHAR(150) NOT NULL,
    kpi_metric_code VARCHAR(80),
    video_title TEXT NOT NULL,
    channel VARCHAR(100) NOT NULL,
    target_quantity INT NOT NULL DEFAULT 1 CHECK (target_quantity >= 1),
    quantity INT NOT NULL DEFAULT 1 CHECK (quantity >= 0),
    adhoc_weight_pct NUMERIC(6,2) NOT NULL DEFAULT 5.0 CHECK (adhoc_weight_pct >= 0 AND adhoc_weight_pct <= 100),
    actual_views BIGINT NOT NULL DEFAULT 0 CHECK (actual_views >= 0),
    is_viral BOOLEAN GENERATED ALWAYS AS (actual_views >= 10000) STORED,
    priority VARCHAR(20) NOT NULL DEFAULT 'Trung bình',
    deadline_date DATE,
    status VARCHAR(40) NOT NULL DEFAULT 'Hoàn thiện',
    video_url TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ads_daily_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    created_by UUID REFERENCES public.profiles(id),
    ad_date DATE NOT NULL,
    period_month DATE GENERATED ALWAYS AS (
        MAKE_DATE(EXTRACT(YEAR FROM ad_date)::INT, EXTRACT(MONTH FROM ad_date)::INT, 1)
    ) STORED,
    campaign_channel VARCHAR(150) NOT NULL,
    campaign_name TEXT,
    kpi_metric_code VARCHAR(80),
    target_quantity INT NOT NULL DEFAULT 1 CHECK (target_quantity >= 1),
    quantity INT NOT NULL DEFAULT 1 CHECK (quantity >= 0),
    adhoc_weight_pct NUMERIC(6,2) NOT NULL DEFAULT 5.0 CHECK (adhoc_weight_pct >= 0 AND adhoc_weight_pct <= 100),
    ad_spend NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (ad_spend >= 0),
    mess_count INT NOT NULL DEFAULT 0 CHECK (mess_count >= 0),
    lead_count INT NOT NULL DEFAULT 0 CHECK (lead_count >= 0),
    cpl NUMERIC(15,2) GENERATED ALWAYS AS (
        CASE WHEN lead_count > 0 THEN ROUND(ad_spend / lead_count, 2) ELSE 0 END
    ) STORED,
    conversion_revenue NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (conversion_revenue >= 0),
    ecommerce_revenue NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (ecommerce_revenue >= 0),
    total_revenue NUMERIC(15,2) GENERATED ALWAYS AS (conversion_revenue + ecommerce_revenue) STORED,
    roas NUMERIC(10,4) GENERATED ALWAYS AS (
        CASE WHEN ad_spend > 0 THEN ROUND((conversion_revenue + ecommerce_revenue) / ad_spend, 4) ELSE 0 END
    ) STORED,
    status VARCHAR(40) NOT NULL DEFAULT 'Đang chạy',
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Bảng nhật ký độc lập dành cho mọi thành viên / chức danh mới được thêm vào hệ thống
CREATE TABLE IF NOT EXISTS public.custom_member_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    role_code VARCHAR(50) NOT NULL REFERENCES public.job_roles(code) ON DELETE CASCADE,
    created_by UUID REFERENCES public.profiles(id),
    task_date DATE NOT NULL,
    period_month DATE GENERATED ALWAYS AS (
        MAKE_DATE(EXTRACT(YEAR FROM task_date)::INT, EXTRACT(MONTH FROM task_date)::INT, 1)
    ) STORED,
    task_category VARCHAR(150) NOT NULL,
    kpi_metric_code VARCHAR(80),
    task_title TEXT NOT NULL,
    channel VARCHAR(100) NOT NULL DEFAULT 'Nội bộ',
    target_quantity NUMERIC(15,2) NOT NULL DEFAULT 1 CHECK (target_quantity > 0),
    actual_value NUMERIC(18,2) NOT NULL DEFAULT 1 CHECK (actual_value >= 0),
    adhoc_weight_pct NUMERIC(6,2) NOT NULL DEFAULT 5.0 CHECK (adhoc_weight_pct >= 0 AND adhoc_weight_pct <= 100),
    status VARCHAR(40) NOT NULL DEFAULT 'Hoàn thành',
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
DECLARE
    r RECORD;
BEGIN
    FOR r IN (
        SELECT conname, conrelid::regclass AS tbl
        FROM pg_constraint
        WHERE contype = 'c'
          AND conrelid IN ('public.content_logs'::regclass, 'public.video_logs'::regclass, 'public.ads_daily_logs'::regclass)
          AND (
              pg_get_constraintdef(oid) LIKE '%task_category%'
              OR pg_get_constraintdef(oid) LIKE '%channel%'
              OR pg_get_constraintdef(oid) LIKE '%status%'
              OR pg_get_constraintdef(oid) LIKE '%campaign_channel%'
              OR pg_get_constraintdef(oid) LIKE '%quantity%'
          )
    ) LOOP
        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I', r.tbl, r.conname);
    END LOOP;
END $$;

ALTER TABLE public.content_logs ALTER COLUMN task_category TYPE VARCHAR(150);
ALTER TABLE public.content_logs ALTER COLUMN channel TYPE VARCHAR(100);
ALTER TABLE public.content_logs ALTER COLUMN status TYPE VARCHAR(40);
ALTER TABLE public.content_logs ADD COLUMN IF NOT EXISTS kpi_metric_code VARCHAR(80);
ALTER TABLE public.content_logs ADD COLUMN IF NOT EXISTS target_quantity INT NOT NULL DEFAULT 1;
ALTER TABLE public.content_logs ADD COLUMN IF NOT EXISTS quantity INT NOT NULL DEFAULT 1;
ALTER TABLE public.content_logs ADD COLUMN IF NOT EXISTS adhoc_weight_pct NUMERIC(6,2) NOT NULL DEFAULT 5.0;
ALTER TABLE public.content_logs ADD COLUMN IF NOT EXISTS priority VARCHAR(20) NOT NULL DEFAULT 'Trung bình';
ALTER TABLE public.content_logs ADD COLUMN IF NOT EXISTS deadline_date DATE;
ALTER TABLE public.content_logs ADD COLUMN IF NOT EXISTS notes TEXT;

ALTER TABLE public.video_logs ALTER COLUMN task_category TYPE VARCHAR(150);
ALTER TABLE public.video_logs ALTER COLUMN channel TYPE VARCHAR(100);
ALTER TABLE public.video_logs ALTER COLUMN status TYPE VARCHAR(40);
ALTER TABLE public.video_logs ADD COLUMN IF NOT EXISTS kpi_metric_code VARCHAR(80);
ALTER TABLE public.video_logs ADD COLUMN IF NOT EXISTS target_quantity INT NOT NULL DEFAULT 1;
ALTER TABLE public.video_logs ADD COLUMN IF NOT EXISTS quantity INT NOT NULL DEFAULT 1;
ALTER TABLE public.video_logs ADD COLUMN IF NOT EXISTS adhoc_weight_pct NUMERIC(6,2) NOT NULL DEFAULT 5.0;
ALTER TABLE public.video_logs ADD COLUMN IF NOT EXISTS priority VARCHAR(20) NOT NULL DEFAULT 'Trung bình';
ALTER TABLE public.video_logs ADD COLUMN IF NOT EXISTS deadline_date DATE;
ALTER TABLE public.video_logs ADD COLUMN IF NOT EXISTS notes TEXT;

ALTER TABLE public.ads_daily_logs ALTER COLUMN campaign_channel TYPE VARCHAR(150);
ALTER TABLE public.ads_daily_logs ADD COLUMN IF NOT EXISTS campaign_name TEXT;
ALTER TABLE public.ads_daily_logs ADD COLUMN IF NOT EXISTS kpi_metric_code VARCHAR(80);
ALTER TABLE public.ads_daily_logs ADD COLUMN IF NOT EXISTS target_quantity INT NOT NULL DEFAULT 1;
ALTER TABLE public.ads_daily_logs ADD COLUMN IF NOT EXISTS quantity INT NOT NULL DEFAULT 1;
ALTER TABLE public.ads_daily_logs ADD COLUMN IF NOT EXISTS adhoc_weight_pct NUMERIC(6,2) NOT NULL DEFAULT 5.0;
ALTER TABLE public.ads_daily_logs ADD COLUMN IF NOT EXISTS status VARCHAR(40) NOT NULL DEFAULT 'Đang chạy';

CREATE INDEX IF NOT EXISTS idx_content_logs_period ON public.content_logs(period_month, status);
CREATE INDEX IF NOT EXISTS idx_video_logs_period ON public.video_logs(period_month, status);
CREATE INDEX IF NOT EXISTS idx_ads_daily_logs_period ON public.ads_daily_logs(period_month, campaign_channel);
CREATE INDEX IF NOT EXISTS idx_custom_member_logs_period ON public.custom_member_logs(role_code, period_month, status);
CREATE INDEX IF NOT EXISTS idx_task_catalog_role ON public.task_catalog(role_code, catalog_type, is_active);

CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_content_logs_updated_at ON public.content_logs;
CREATE TRIGGER trg_content_logs_updated_at BEFORE UPDATE ON public.content_logs
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_video_logs_updated_at ON public.video_logs;
CREATE TRIGGER trg_video_logs_updated_at BEFORE UPDATE ON public.video_logs
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_ads_daily_logs_updated_at ON public.ads_daily_logs;
CREATE TRIGGER trg_ads_daily_logs_updated_at BEFORE UPDATE ON public.ads_daily_logs
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_custom_member_logs_updated_at ON public.custom_member_logs;
CREATE TRIGGER trg_custom_member_logs_updated_at BEFORE UPDATE ON public.custom_member_logs
    FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Trigger tự động ánh xạ bất kỳ email nào có trong public.team_members vào public.profiles khi tạo Auth User
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER AS $$
DECLARE
    tm RECORD;
BEGIN
    SELECT * INTO tm
    FROM public.team_members
    WHERE LOWER(TRIM(email)) = LOWER(TRIM(NEW.email))
      AND is_active = TRUE
    LIMIT 1;

    IF FOUND THEN
        INSERT INTO public.profiles (id, full_name, email, role_code)
        VALUES (NEW.id, tm.display_title, LOWER(TRIM(NEW.email)), tm.role_code)
        ON CONFLICT (id) DO UPDATE
        SET full_name = EXCLUDED.full_name,
            email     = EXCLUDED.email,
            role_code = EXCLUDED.role_code;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ============================================================================
-- 4. VIEWS TÍNH TOÁN KPI TỰ ĐỘNG (BAO GỒM CẢ THÀNH VIÊN MỚI & TASK PHÁT SINH)
-- ============================================================================

CREATE OR REPLACE VIEW public.v_monthly_raw_metrics AS
WITH content_normalized AS (
    SELECT
        period_month,
        COALESCE(
            NULLIF(NULLIF(kpi_metric_code, ''), 'AUTO'),
            CASE task_category
                WHEN 'Bài đăng Social / Zalo / Web' THEN 'CNT_POSTS'
                WHEN 'Kịch bản video / Bài PR B2B'  THEN 'CNT_SCRIPTS'
                WHEN 'Tương tác tự nhiên / Seeding' THEN 'CNT_SEEDING'
                ELSE 'ADHOC_KPI'
            END
        ) AS resolved_metric,
        GREATEST(COALESCE(target_quantity, 1), 1) AS t_qty,
        GREATEST(COALESCE(quantity, 1), 0) AS a_qty,
        COALESCE(adhoc_weight_pct, 5.0) / 100.0 AS w_ratio,
        views_or_interactions,
        status
    FROM public.content_logs
),
content_agg AS (
    SELECT
        period_month,
        COALESCE(SUM(a_qty) FILTER (WHERE resolved_metric = 'CNT_POSTS' AND status IN ('Đã đăng', 'Hoàn thành')), 0) AS posts_published,
        COALESCE(SUM(a_qty) FILTER (WHERE resolved_metric = 'CNT_SCRIPTS' AND status IN ('Đã đăng', 'Hoàn thành')), 0) AS scripts_completed,
        COALESCE(SUM(views_or_interactions) FILTER (WHERE resolved_metric = 'CNT_SEEDING'), 0) AS seeding_interactions,
        CASE WHEN COALESCE(SUM(t_qty), 0) > 0
            THEN LEAST(1.5, COALESCE(SUM(a_qty) FILTER (WHERE status IN ('Đã đăng', 'Hoàn thành')), 0)::NUMERIC / SUM(t_qty)::NUMERIC)
            ELSE 0
        END AS on_time_rate,
        COALESCE(SUM(t_qty) FILTER (WHERE resolved_metric = 'ADHOC_KPI'), 0) AS adhoc_assigned,
        COALESCE(SUM(a_qty) FILTER (WHERE resolved_metric = 'ADHOC_KPI' AND status IN ('Đã đăng', 'Hoàn thành')), 0) AS adhoc_completed,
        COALESCE(SUM(w_ratio * LEAST(1.5, a_qty::NUMERIC / t_qty::NUMERIC)) FILTER (WHERE resolved_metric = 'ADHOC_KPI' AND status IN ('Đã đăng', 'Hoàn thành')), 0) AS adhoc_bonus_score
    FROM content_normalized
    GROUP BY period_month
),
video_normalized AS (
    SELECT
        period_month,
        COALESCE(
            NULLIF(NULLIF(kpi_metric_code, ''), 'AUTO'),
            CASE task_category
                WHEN 'Video Short-form (TikTok/Reels)' THEN 'VID_SHORT'
                WHEN 'Video Ads / Review B2B'          THEN 'VID_ADS_B2B'
                ELSE 'ADHOC_KPI'
            END
        ) AS resolved_metric,
        GREATEST(COALESCE(target_quantity, 1), 1) AS t_qty,
        GREATEST(COALESCE(quantity, 1), 0) AS a_qty,
        COALESCE(adhoc_weight_pct, 5.0) / 100.0 AS w_ratio,
        actual_views,
        is_viral,
        status
    FROM public.video_logs
),
video_agg AS (
    SELECT
        period_month,
        COALESCE(SUM(a_qty) FILTER (WHERE resolved_metric = 'VID_SHORT' AND status IN ('Hoàn thiện', 'Hoàn thành')), 0) AS short_videos_done,
        COALESCE(SUM(a_qty) FILTER (WHERE resolved_metric = 'VID_ADS_B2B' AND status IN ('Hoàn thiện', 'Hoàn thành')), 0) AS ads_videos_done,
        COALESCE(SUM(a_qty) FILTER (WHERE status IN ('Hoàn thiện', 'Hoàn thành')), 0) AS total_videos_done,
        COALESCE(SUM(actual_views), 0) AS total_video_views,
        COUNT(*) FILTER (WHERE is_viral = TRUE) AS viral_clips_count,
        CASE WHEN COALESCE(SUM(t_qty), 0) > 0
            THEN LEAST(1.5, COALESCE(SUM(a_qty) FILTER (WHERE status IN ('Hoàn thiện', 'Hoàn thành')), 0)::NUMERIC / SUM(t_qty)::NUMERIC)
            ELSE 0
        END AS on_time_rate,
        COALESCE(SUM(t_qty) FILTER (WHERE resolved_metric = 'ADHOC_KPI'), 0) AS adhoc_assigned,
        COALESCE(SUM(a_qty) FILTER (WHERE resolved_metric = 'ADHOC_KPI' AND status IN ('Hoàn thiện', 'Hoàn thành')), 0) AS adhoc_completed,
        COALESCE(SUM(w_ratio * LEAST(1.5, a_qty::NUMERIC / t_qty::NUMERIC)) FILTER (WHERE resolved_metric = 'ADHOC_KPI' AND status IN ('Hoàn thiện', 'Hoàn thành')), 0) AS adhoc_bonus_score
    FROM video_normalized
    GROUP BY period_month
),
ads_normalized AS (
    SELECT
        period_month,
        COALESCE(
            NULLIF(NULLIF(kpi_metric_code, ''), 'AUTO'),
            CASE campaign_channel
                WHEN 'Facebook Mess - Sỉ Cà Phê'          THEN 'FIXED_ADS'
                WHEN 'Facebook Lead - Mở Quán'           THEN 'FIXED_ADS'
                WHEN 'TikTok Ads - Hạt Rang Xay'         THEN 'FIXED_ADS'
                WHEN 'Google Search - B2B Roastery'      THEN 'FIXED_ADS'
                WHEN 'Shopee Ads - Gian Hàng Chính Hãng' THEN 'FIXED_ADS'
                ELSE 'ADHOC_KPI'
            END
        ) AS resolved_metric,
        GREATEST(COALESCE(target_quantity, 1), 1) AS t_qty,
        GREATEST(COALESCE(quantity, 1), 0) AS a_qty,
        COALESCE(adhoc_weight_pct, 5.0) / 100.0 AS w_ratio,
        ad_spend,
        mess_count,
        lead_count,
        conversion_revenue,
        ecommerce_revenue,
        total_revenue,
        status
    FROM public.ads_daily_logs
),
ads_agg AS (
    SELECT
        period_month,
        COALESCE(SUM(ad_spend), 0) AS total_ad_spend,
        COALESCE(SUM(mess_count), 0) AS total_mess,
        COALESCE(SUM(lead_count), 0) AS total_leads,
        CASE WHEN COALESCE(SUM(lead_count), 0) > 0
            THEN COALESCE(SUM(ad_spend), 0) / SUM(lead_count)
            ELSE 0
        END AS avg_cpl,
        COALESCE(SUM(conversion_revenue), 0) AS conversion_revenue,
        COALESCE(SUM(ecommerce_revenue), 0) AS ecommerce_revenue,
        COALESCE(SUM(total_revenue), 0) AS total_marketing_revenue,
        CASE WHEN COALESCE(SUM(ad_spend), 0) > 0
            THEN COALESCE(SUM(total_revenue), 0) / SUM(ad_spend)
            ELSE 0
        END AS avg_roas,
        COALESCE(SUM(t_qty) FILTER (WHERE resolved_metric = 'ADHOC_KPI'), 0) AS adhoc_assigned,
        COALESCE(SUM(a_qty) FILTER (WHERE resolved_metric = 'ADHOC_KPI' AND status IN ('Đang chạy', 'Hoàn thành', 'Tối ưu')), 0) AS adhoc_completed,
        COALESCE(SUM(w_ratio * LEAST(1.5, a_qty::NUMERIC / t_qty::NUMERIC)) FILTER (WHERE resolved_metric = 'ADHOC_KPI' AND status IN ('Đang chạy', 'Hoàn thành', 'Tối ưu')), 0) AS adhoc_bonus_score
    FROM ads_normalized
    GROUP BY period_month
),
custom_adhoc_agg AS (
    SELECT
        period_month,
        COALESCE(SUM(target_quantity) FILTER (WHERE COALESCE(kpi_metric_code, 'ADHOC_KPI') = 'ADHOC_KPI'), 0) AS adhoc_assigned,
        COALESCE(SUM(actual_value) FILTER (WHERE COALESCE(kpi_metric_code, 'ADHOC_KPI') = 'ADHOC_KPI' AND status IN ('Hoàn thành', 'Đã đăng', 'Hoàn thiện')), 0) AS adhoc_completed
    FROM public.custom_member_logs
    GROUP BY period_month
)
SELECT
    rp.period_month,
    rp.period_label,
    COALESCE(c.posts_published, 0) AS content_posts,
    COALESCE(c.scripts_completed, 0) AS content_scripts,
    COALESCE(c.seeding_interactions, 0) AS content_seeding,
    COALESCE(c.on_time_rate, 0) AS content_ontime_rate,
    COALESCE(c.adhoc_assigned, 0) AS content_adhoc_assigned,
    COALESCE(c.adhoc_completed, 0) AS content_adhoc_completed,
    ROUND(COALESCE(c.adhoc_bonus_score, 0), 4) AS content_adhoc_bonus,
    COALESCE(v.short_videos_done, 0) AS video_short_done,
    COALESCE(v.ads_videos_done, 0) AS video_ads_done,
    COALESCE(v.total_videos_done, 0) AS video_total_done,
    COALESCE(v.total_video_views, 0) AS video_total_views,
    COALESCE(v.viral_clips_count, 0) AS video_viral_clips,
    COALESCE(v.on_time_rate, 0) AS video_ontime_rate,
    COALESCE(v.adhoc_assigned, 0) AS video_adhoc_assigned,
    COALESCE(v.adhoc_completed, 0) AS video_adhoc_completed,
    ROUND(COALESCE(v.adhoc_bonus_score, 0), 4) AS video_adhoc_bonus,
    COALESCE(a.total_ad_spend, 0) AS ads_spend,
    COALESCE(a.total_mess, 0) AS ads_mess,
    COALESCE(a.total_leads, 0) AS ads_leads,
    COALESCE(a.avg_cpl, 0) AS ads_avg_cpl,
    COALESCE(a.conversion_revenue, 0) AS conversion_revenue,
    COALESCE(a.ecommerce_revenue, 0) AS ecommerce_revenue,
    COALESCE(a.total_marketing_revenue, 0) AS total_marketing_revenue,
    COALESCE(a.avg_roas, 0) AS ads_avg_roas,
    COALESCE(a.adhoc_assigned, 0) AS ads_adhoc_assigned,
    COALESCE(a.adhoc_completed, 0) AS ads_adhoc_completed,
    ROUND(COALESCE(a.adhoc_bonus_score, 0), 4) AS ads_adhoc_bonus,
    (COALESCE(c.adhoc_assigned, 0) + COALESCE(v.adhoc_assigned, 0) + COALESCE(a.adhoc_assigned, 0) + COALESCE(ca.adhoc_assigned, 0)) AS adhoc_assigned_total,
    (COALESCE(c.adhoc_completed, 0) + COALESCE(v.adhoc_completed, 0) + COALESCE(a.adhoc_completed, 0) + COALESCE(ca.adhoc_completed, 0)) AS adhoc_completed_total
FROM public.reporting_periods rp
LEFT JOIN content_agg c ON c.period_month = rp.period_month
LEFT JOIN video_agg v ON v.period_month = rp.period_month
LEFT JOIN ads_agg a ON a.period_month = rp.period_month
LEFT JOIN custom_adhoc_agg ca ON ca.period_month = rp.period_month;

CREATE OR REPLACE VIEW public.v_kpi_monthly_scorecard AS
WITH custom_metric_agg AS (
    SELECT
        period_month,
        role_code,
        kpi_metric_code,
        SUM(actual_value) AS sum_val,
        AVG(actual_value) AS avg_val
    FROM public.custom_member_logs
    WHERE kpi_metric_code IS NOT NULL
      AND kpi_metric_code NOT IN ('', 'AUTO', 'ADHOC_KPI')
      AND status IN ('Hoàn thành', 'Đã đăng', 'Hoàn thiện', 'Đang chạy', 'Tối ưu')
    GROUP BY period_month, role_code, kpi_metric_code
),
actual_mapped AS (
    SELECT
        m.period_month,
        m.period_label,
        kd.id AS kpi_id,
        kd.role_code,
        jr.title AS role_title,
        kd.metric_code,
        kd.metric_name,
        kd.unit,
        kd.weight,
        kd.direction,
        kd.max_cap_ratio,
        kd.sort_order,
        kt.target_value,
        CASE kd.metric_code
            WHEN 'CNT_POSTS'       THEN m.content_posts::NUMERIC
            WHEN 'CNT_SCRIPTS'     THEN m.content_scripts::NUMERIC
            WHEN 'CNT_SEEDING'     THEN m.content_seeding::NUMERIC
            WHEN 'CNT_ONTIME'      THEN m.content_ontime_rate
            WHEN 'VID_SHORT'       THEN m.video_short_done::NUMERIC
            WHEN 'VID_ADS_B2B'     THEN m.video_ads_done::NUMERIC
            WHEN 'VID_VIRAL'       THEN m.video_viral_clips::NUMERIC
            WHEN 'VID_ONTIME'      THEN m.video_ontime_rate
            WHEN 'ADS_MESS'        THEN m.ads_mess::NUMERIC
            WHEN 'ADS_LEADS'       THEN m.ads_leads::NUMERIC
            WHEN 'ADS_CPL'         THEN m.ads_avg_cpl
            WHEN 'ADS_CONV_REV'    THEN m.conversion_revenue
            WHEN 'ADS_ECOM_REV'    THEN m.ecommerce_revenue
            WHEN 'ADS_ROAS'        THEN m.ads_avg_roas
            ELSE COALESCE(
                CASE
                    WHEN kd.unit = '%' OR kd.direction = 'lower_is_better' THEN cma.avg_val
                    ELSE cma.sum_val
                END, 0
            )
        END AS actual_value
    FROM public.v_monthly_raw_metrics m
    CROSS JOIN public.kpi_definitions kd
    JOIN public.job_roles jr ON jr.code = kd.role_code
    JOIN public.kpi_monthly_targets kt ON kt.kpi_id = kd.id AND kt.period_month = m.period_month
    LEFT JOIN custom_metric_agg cma
        ON cma.period_month = m.period_month
       AND cma.role_code = kd.role_code
       AND cma.kpi_metric_code = kd.metric_code
)
SELECT
    period_month,
    period_label,
    role_code,
    role_title,
    sort_order,
    metric_code,
    metric_name,
    unit,
    weight,
    target_value,
    ROUND(actual_value, 4) AS actual_value,
    ROUND(
        CASE
            WHEN actual_value <= 0 THEN 0
            WHEN direction = 'lower_is_better' THEN LEAST(max_cap_ratio, target_value / actual_value)
            ELSE LEAST(max_cap_ratio, actual_value / target_value)
        END, 4
    ) AS capped_completion_ratio,
    ROUND(
        weight * (
            CASE
                WHEN actual_value <= 0 THEN 0
                WHEN direction = 'lower_is_better' THEN LEAST(max_cap_ratio, target_value / actual_value)
                ELSE LEAST(max_cap_ratio, actual_value / target_value)
            END
        ), 4
    ) AS weighted_score
FROM actual_mapped;

CREATE OR REPLACE VIEW public.v_role_monthly_summary AS
WITH fixed_scores AS (
    SELECT
        period_month,
        period_label,
        role_code,
        role_title,
        SUM(weight) AS total_weight,
        ROUND(SUM(weighted_score), 4) AS fixed_kpi_score
    FROM public.v_kpi_monthly_scorecard
    GROUP BY period_month, period_label, role_code, role_title
),
custom_role_adhoc AS (
    SELECT
        period_month,
        role_code,
        ROUND(
            COALESCE(
                SUM((COALESCE(adhoc_weight_pct, 5.0) / 100.0) * LEAST(1.5, actual_value::NUMERIC / GREATEST(target_quantity, 1)::NUMERIC))
                FILTER (WHERE COALESCE(kpi_metric_code, 'ADHOC_KPI') = 'ADHOC_KPI' AND status IN ('Hoàn thành', 'Đã đăng', 'Hoàn thiện')),
                0
            ), 4
        ) AS bonus_score
    FROM public.custom_member_logs
    GROUP BY period_month, role_code
)
SELECT
    f.period_month,
    f.period_label,
    f.role_code,
    f.role_title,
    f.total_weight,
    f.fixed_kpi_score,
    CASE f.role_code
        WHEN 'content_marketing' THEN m.content_adhoc_bonus
        WHEN 'video_editor'      THEN m.video_adhoc_bonus
        WHEN 'performance_ads'   THEN m.ads_adhoc_bonus
        ELSE COALESCE(cra.bonus_score, 0)
    END AS adhoc_bonus_score,
    LEAST(
        1.50,
        f.fixed_kpi_score + CASE f.role_code
            WHEN 'content_marketing' THEN m.content_adhoc_bonus
            WHEN 'video_editor'      THEN m.video_adhoc_bonus
            WHEN 'performance_ads'   THEN m.ads_adhoc_bonus
            ELSE COALESCE(cra.bonus_score, 0)
        END
    ) AS total_kpi_score,
    CASE
        WHEN LEAST(
            1.50,
            f.fixed_kpi_score + CASE f.role_code
                WHEN 'content_marketing' THEN m.content_adhoc_bonus
                WHEN 'video_editor'      THEN m.video_adhoc_bonus
                WHEN 'performance_ads'   THEN m.ads_adhoc_bonus
                ELSE COALESCE(cra.bonus_score, 0)
            END
        ) >= 0.90 THEN 'Xuất sắc'
        WHEN LEAST(
            1.50,
            f.fixed_kpi_score + CASE f.role_code
                WHEN 'content_marketing' THEN m.content_adhoc_bonus
                WHEN 'video_editor'      THEN m.video_adhoc_bonus
                WHEN 'performance_ads'   THEN m.ads_adhoc_bonus
                ELSE COALESCE(cra.bonus_score, 0)
            END
        ) >= 0.75 THEN 'Đạt yêu cầu'
        ELSE 'Cần cải thiện'
    END AS rating_label
FROM fixed_scores f
JOIN public.v_monthly_raw_metrics m ON m.period_month = f.period_month
LEFT JOIN custom_role_adhoc cra ON cra.period_month = f.period_month AND cra.role_code = f.role_code;

CREATE OR REPLACE VIEW public.v_marketing_executive_dashboard AS
WITH team_kpi AS (
    SELECT
        period_month,
        ROUND(AVG(total_kpi_score), 4) AS team_avg_kpi_score
    FROM public.v_role_monthly_summary
    GROUP BY period_month
)
SELECT
    r.period_month,
    r.period_label,
    COALESCE(tk.team_avg_kpi_score, 0) AS team_avg_kpi_score,
    CASE
        WHEN COALESCE(tk.team_avg_kpi_score, 0) >= 0.90 THEN 'Xuất sắc'
        WHEN COALESCE(tk.team_avg_kpi_score, 0) >= 0.75 THEN 'Đạt yêu cầu'
        ELSE 'Cần cải thiện'
    END AS team_rating,
    r.adhoc_assigned_total,
    r.adhoc_completed_total,
    r.video_total_views,
    r.video_viral_clips,
    r.ads_spend,
    r.ads_mess,
    r.ads_leads,
    ROUND(r.ads_avg_cpl, 0) AS ads_avg_cpl,
    ROUND(r.ads_avg_roas, 2) AS ads_avg_roas,
    r.conversion_revenue,
    r.ecommerce_revenue,
    r.total_marketing_revenue,
    r.content_posts,
    r.content_scripts,
    r.video_total_done,
    (r.content_posts + r.video_total_done) AS total_completed_assets
FROM public.v_monthly_raw_metrics r
LEFT JOIN team_kpi tk ON tk.period_month = r.period_month
ORDER BY r.period_month;

-- ============================================================================
-- 5. RLS PHÂN QUYỀN CHẶT THEO CHỨC DANH & CẤP QUYỀN SCHEMA PUBLIC
-- ============================================================================

ALTER TABLE public.job_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reporting_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kpi_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kpi_monthly_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ads_daily_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_member_logs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS VARCHAR AS $$
    SELECT COALESCE(
        (SELECT role_code FROM public.profiles WHERE id = auth.uid()),
        (SELECT role_code FROM public.team_members WHERE LOWER(TRIM(email)) = LOWER(TRIM(auth.jwt() ->> 'email')) AND is_active = TRUE)
    );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- job_roles & team_members
DROP POLICY IF EXISTS "read_all_authenticated_roles" ON public.job_roles;
CREATE POLICY "read_all_authenticated_roles" ON public.job_roles FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "manager_manage_job_roles" ON public.job_roles;
CREATE POLICY "manager_manage_job_roles" ON public.job_roles
    FOR ALL TO authenticated
    USING (public.current_user_role() = 'marketing_manager')
    WITH CHECK (public.current_user_role() = 'marketing_manager');

DROP POLICY IF EXISTS "read_team_members" ON public.team_members;
CREATE POLICY "read_team_members" ON public.team_members FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "manager_manage_team_members" ON public.team_members;
CREATE POLICY "manager_manage_team_members" ON public.team_members
    FOR ALL TO authenticated
    USING (public.current_user_role() = 'marketing_manager')
    WITH CHECK (public.current_user_role() = 'marketing_manager');

-- profiles
DROP POLICY IF EXISTS "read_own_or_manager_profiles" ON public.profiles;
CREATE POLICY "read_own_or_manager_profiles" ON public.profiles
    FOR SELECT TO authenticated
    USING (id = auth.uid() OR public.current_user_role() = 'marketing_manager');

DROP POLICY IF EXISTS "self_or_manager_insert_profile" ON public.profiles;
CREATE POLICY "self_or_manager_insert_profile" ON public.profiles
    FOR INSERT TO authenticated
    WITH CHECK (id = auth.uid() OR public.current_user_role() = 'marketing_manager');

DROP POLICY IF EXISTS "manager_manage_profiles" ON public.profiles;
CREATE POLICY "manager_manage_profiles" ON public.profiles
    FOR UPDATE TO authenticated
    USING (id = auth.uid() OR public.current_user_role() = 'marketing_manager');

-- reporting_periods
DROP POLICY IF EXISTS "read_all_authenticated_periods" ON public.reporting_periods;
CREATE POLICY "read_all_authenticated_periods" ON public.reporting_periods FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "manager_manage_periods" ON public.reporting_periods;
CREATE POLICY "manager_manage_periods" ON public.reporting_periods
    FOR ALL TO authenticated
    USING (public.current_user_role() = 'marketing_manager')
    WITH CHECK (public.current_user_role() = 'marketing_manager');

-- task_catalog
DROP POLICY IF EXISTS "rbac_task_catalog_read" ON public.task_catalog;
CREATE POLICY "rbac_task_catalog_read" ON public.task_catalog
    FOR SELECT TO authenticated
    USING (role_code = public.current_user_role() OR public.current_user_role() = 'marketing_manager');

DROP POLICY IF EXISTS "rbac_task_catalog_write" ON public.task_catalog;
CREATE POLICY "rbac_task_catalog_write" ON public.task_catalog
    FOR ALL TO authenticated
    USING (role_code = public.current_user_role() OR public.current_user_role() = 'marketing_manager')
    WITH CHECK (role_code = public.current_user_role() OR public.current_user_role() = 'marketing_manager');

-- kpi_definitions & kpi_monthly_targets (Manager có thể thêm/sửa/xóa KPI riêng từng thành viên)
DROP POLICY IF EXISTS "read_role_or_manager_kpi_defs" ON public.kpi_definitions;
CREATE POLICY "read_role_or_manager_kpi_defs" ON public.kpi_definitions
    FOR SELECT TO authenticated
    USING (role_code = public.current_user_role() OR public.current_user_role() = 'marketing_manager');

DROP POLICY IF EXISTS "manager_manage_kpi_defs" ON public.kpi_definitions;
CREATE POLICY "manager_manage_kpi_defs" ON public.kpi_definitions
    FOR ALL TO authenticated
    USING (public.current_user_role() = 'marketing_manager')
    WITH CHECK (public.current_user_role() = 'marketing_manager');

DROP POLICY IF EXISTS "read_all_authenticated_targets" ON public.kpi_monthly_targets;
CREATE POLICY "read_all_authenticated_targets" ON public.kpi_monthly_targets FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "manager_manage_targets" ON public.kpi_monthly_targets;
CREATE POLICY "manager_manage_targets" ON public.kpi_monthly_targets
    FOR ALL TO authenticated
    USING (public.current_user_role() = 'marketing_manager')
    WITH CHECK (public.current_user_role() = 'marketing_manager');

-- Logs của từng bộ phận
DROP POLICY IF EXISTS "rbac_content_logs" ON public.content_logs;
CREATE POLICY "rbac_content_logs" ON public.content_logs
    FOR ALL TO authenticated
    USING (public.current_user_role() IN ('content_marketing', 'marketing_manager'))
    WITH CHECK (public.current_user_role() IN ('content_marketing', 'marketing_manager'));

DROP POLICY IF EXISTS "rbac_video_logs" ON public.video_logs;
CREATE POLICY "rbac_video_logs" ON public.video_logs
    FOR ALL TO authenticated
    USING (public.current_user_role() IN ('video_editor', 'marketing_manager'))
    WITH CHECK (public.current_user_role() IN ('video_editor', 'marketing_manager'));

DROP POLICY IF EXISTS "rbac_ads_logs" ON public.ads_daily_logs;
CREATE POLICY "rbac_ads_logs" ON public.ads_daily_logs
    FOR ALL TO authenticated
    USING (public.current_user_role() IN ('performance_ads', 'marketing_manager'))
    WITH CHECK (public.current_user_role() IN ('performance_ads', 'marketing_manager'));

DROP POLICY IF EXISTS "rbac_custom_member_logs" ON public.custom_member_logs;
CREATE POLICY "rbac_custom_member_logs" ON public.custom_member_logs
    FOR ALL TO authenticated
    USING (role_code = public.current_user_role() OR public.current_user_role() = 'marketing_manager')
    WITH CHECK (role_code = public.current_user_role() OR public.current_user_role() = 'marketing_manager');

-- Cấp đầy đủ quyền bảng & Views cho authenticated
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;

DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.content_logs; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.video_logs; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.ads_daily_logs; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.custom_member_logs; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.task_catalog; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.job_roles; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.team_members; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============================================================================
-- 6. SEED DATA — KHỞI TẠO 4 CHỨC DANH CỐT LÕI & ĐỒNG BỘ TÀI KHOẢN
-- ============================================================================

INSERT INTO public.job_roles (code, title, employment_type, description, is_system, sort_order) VALUES
('marketing_manager', 'Marketing Manager', 'manager',      'Quản lý toàn bộ phòng Marketing Voido Coffee Roaster', TRUE, 1),
('content_marketing', 'Content Marketing', 'full_time',    'Phụ trách bài đăng Social/Zalo/Web, kịch bản B2B, POSM và Seeding', TRUE, 2),
('video_editor',      'Video Editor',      'collaborator', 'CTV Edit Video Short-form, Video Ads/Review B2B & Motion', TRUE, 3),
('performance_ads',   'Performance Ads',   'full_time',    'Phụ trách quảng cáo Mess, Lead, Doanh thu chuyển đổi & Shopee TMĐT', TRUE, 4)
ON CONFLICT (code) DO UPDATE
SET is_system = TRUE,
    sort_order = EXCLUDED.sort_order;

INSERT INTO public.team_members (email, role_code, display_title) VALUES
('marketing.manager@caphevoido.com', 'marketing_manager', 'Marketing Manager'),
('content.marketing@caphevoido.com', 'content_marketing', 'Content Marketing'),
('video.editor@caphevoido.com',      'video_editor',      'Video Editor'),
('performance.ads@caphevoido.com',   'performance_ads',   'Performance Ads')
ON CONFLICT (email) DO UPDATE
SET role_code     = EXCLUDED.role_code,
    display_title = EXCLUDED.display_title;

INSERT INTO public.profiles (id, full_name, email, role_code)
SELECT
    u.id,
    tm.display_title,
    LOWER(TRIM(u.email)),
    tm.role_code
FROM auth.users u
JOIN public.team_members tm ON LOWER(TRIM(u.email)) = LOWER(TRIM(tm.email))
ON CONFLICT (id) DO UPDATE
SET full_name = EXCLUDED.full_name,
    email     = EXCLUDED.email,
    role_code = EXCLUDED.role_code;

INSERT INTO public.reporting_periods (period_month)
SELECT GENERATE_SERIES('2026-12-01'::DATE, '2027-12-01'::DATE, '1 month'::INTERVAL)::DATE
ON CONFLICT (period_month) DO NOTHING;

INSERT INTO public.task_catalog (role_code, catalog_type, name, kpi_metric_code, sort_order) VALUES
('content_marketing', 'task_type', 'Bài đăng Social / Zalo / Web',         'CNT_POSTS',   1),
('content_marketing', 'task_type', 'Kịch bản video / Bài PR B2B',          'CNT_SCRIPTS', 2),
('content_marketing', 'task_type', 'Tương tác tự nhiên / Seeding',          'CNT_SEEDING', 3),
('content_marketing', 'task_type', 'Thiết kế POSM / Ấn phẩm Marketing',     'ADHOC_KPI',   4),
('content_marketing', 'task_type', 'Tổ chức Workshop / Sự kiện B2B',        'ADHOC_KPI',   5),
('content_marketing', 'task_type', 'Task phát sinh / Nghiên cứu thị trường', 'ADHOC_KPI',  6),
('content_marketing', 'channel',   'Facebook',            NULL, 1),
('content_marketing', 'channel',   'TikTok',              NULL, 2),
('content_marketing', 'channel',   'Zalo OA',             NULL, 3),
('content_marketing', 'channel',   'Website',             NULL, 4),
('content_marketing', 'channel',   'Instagram',           NULL, 5),
('content_marketing', 'channel',   'Group Seeding',       NULL, 6),
('content_marketing', 'channel',   'Canva / POSM In ấn',  NULL, 7),

('video_editor', 'task_type', 'Video Short-form (TikTok/Reels)',         'VID_SHORT',   1),
('video_editor', 'task_type', 'Video Ads / Review B2B',                  'VID_ADS_B2B', 2),
('video_editor', 'task_type', 'Motion Graphic / Cắt ghép sự kiện',       'ADHOC_KPI',   3),
('video_editor', 'task_type', 'Task phát sinh / Edit ảnh & Banner động', 'ADHOC_KPI',   4),
('video_editor', 'channel',   'TikTok',         NULL, 1),
('video_editor', 'channel',   'Facebook Reels', NULL, 2),
('video_editor', 'channel',   'YouTube Shorts', NULL, 3),
('video_editor', 'channel',   'Ads Campaign',   NULL, 4),
('video_editor', 'channel',   'YouTube',        NULL, 5),

('performance_ads', 'task_type', 'Facebook Mess - Sỉ Cà Phê',                      'FIXED_ADS', 1),
('performance_ads', 'task_type', 'Facebook Lead - Mở Quán',                       'FIXED_ADS', 2),
('performance_ads', 'task_type', 'TikTok Ads - Hạt Rang Xay',                     'FIXED_ADS', 3),
('performance_ads', 'task_type', 'Google Search - B2B Roastery',                  'FIXED_ADS', 4),
('performance_ads', 'task_type', 'Shopee Ads - Gian Hàng Chính Hãng',             'FIXED_ADS', 5),
('performance_ads', 'task_type', 'Task phát sinh: Setup Tracking / Landing Page', 'ADHOC_KPI', 6),
('performance_ads', 'task_type', 'Task phát sinh: Tối ưu Gian hàng Shopee / Sàn', 'ADHOC_KPI', 7)
ON CONFLICT (role_code, catalog_type, name) DO NOTHING;

INSERT INTO public.kpi_definitions (role_code, metric_code, metric_name, unit, weight, direction, sort_order, notes) VALUES
('content_marketing', 'CNT_POSTS',    'Số lượng bài đăng trong tháng (Social/Zalo/Web)', 'Bài',      0.35, 'higher_is_better', 1, 'Tính bài trạng thái Đã đăng / Hoàn thành'),
('content_marketing', 'CNT_SCRIPTS',  'Kịch bản video / bài PR B2B hoàn thiện',          'Kịch bản', 0.35, 'higher_is_better', 2, 'Tính kịch bản trạng thái Đã đăng / Hoàn thành'),
('content_marketing', 'CNT_SEEDING',  'Tổng lượt tương tác / Seeding tự nhiên',          'Lượt',     0.20, 'higher_is_better', 3, 'Cộng dồn tương tác Seeding'),
('content_marketing', 'CNT_ONTIME',   'Tỷ lệ hoàn thành đúng tiến độ (Cố định & Phát sinh)', '%',    0.10, 'higher_is_better', 4, 'Tổng SL hoàn thành / Tổng SL giao'),
('video_editor',      'VID_SHORT',    'Số lượng Video Short-form hoàn thiện (TikTok/Reels)', 'Video', 0.45, 'higher_is_better', 1, 'Trạng thái Hoàn thiện / Hoàn thành'),
('video_editor',      'VID_ADS_B2B',  'Số lượng Video Ads / Review B2B hoàn thiện',          'Video', 0.20, 'higher_is_better', 2, 'Trạng thái Hoàn thiện / Hoàn thành'),
('video_editor',      'VID_VIRAL',    'Số clip viral đạt mốc >= 10,000 Views',               'Clip',  0.20, 'higher_is_better', 3, 'Đếm clip có actual_views >= 10000'),
('video_editor',      'VID_ONTIME',   'Tỷ lệ bàn giao đúng hạn (Cố định & Phát sinh)',       '%',     0.15, 'higher_is_better', 4, 'Tổng SL hoàn thiện / Tổng SL giao'),
('performance_ads',   'ADS_MESS',     'Tổng lượng Mess (Tin nhắn khách hàng)',               'Mess',  0.20, 'higher_is_better', 1, 'Càng cao càng tốt (Trần 150%)'),
('performance_ads',   'ADS_LEADS',    'Tổng lượng Lead (SĐT / Form / Đặt mẫu thử)',          'Lead',  0.20, 'higher_is_better', 2, 'Càng cao càng tốt (Trần 150%)'),
('performance_ads',   'ADS_CPL',      'Chi phí trung bình / Lead (CPL)',                     'VNĐ',   0.15, 'lower_is_better',  3, 'Chi phí thấp hơn KPI = vượt chuẩn'),
('performance_ads',   'ADS_CONV_REV', 'Doanh thu chuyển đổi từ Ads (Mess/Lead/Web)',         'VNĐ',   0.20, 'higher_is_better', 4, 'Doanh thu chốt đơn từ Mess/Lead'),
('performance_ads',   'ADS_ECOM_REV', 'Doanh thu Thương mại điện tử (Shopee / Sàn TMĐT)',    'VNĐ',   0.15, 'higher_is_better', 5, 'Doanh thu đơn hàng sàn TMĐT'),
('performance_ads',   'ADS_ROAS',     'Chỉ số ROAS trung bình toàn chiến dịch',              'Lần',   0.10, 'higher_is_better', 6, 'Tổng doanh thu / Ngân sách chi')
ON CONFLICT (metric_code) DO NOTHING;

INSERT INTO public.kpi_monthly_targets (period_month, kpi_id, target_value)
SELECT
    rp.period_month,
    kd.id,
    CASE kd.metric_code
        WHEN 'CNT_POSTS'    THEN 20
        WHEN 'CNT_SCRIPTS'  THEN 12
        WHEN 'CNT_SEEDING'  THEN 3000
        WHEN 'CNT_ONTIME'   THEN 0.95
        WHEN 'VID_SHORT'    THEN 20
        WHEN 'VID_ADS_B2B'  THEN 4
        WHEN 'VID_VIRAL'    THEN 5
        WHEN 'VID_ONTIME'   THEN 0.95
        WHEN 'ADS_MESS'     THEN 300
        WHEN 'ADS_LEADS'    THEN 120
        WHEN 'ADS_CPL'      THEN 95000
        WHEN 'ADS_CONV_REV' THEN 80000000
        WHEN 'ADS_ECOM_REV' THEN 40000000
        WHEN 'ADS_ROAS'     THEN 4.0
    END
FROM public.reporting_periods rp
CROSS JOIN public.kpi_definitions kd
ON CONFLICT (period_month, kpi_id) DO NOTHING;
