-- ============================================================================
-- VOIDO COFFEE ROASTER — MARKETING ERP DATABASE SCHEMA (SUPABASE / POSTGRESQL)
-- Kỳ theo dõi: 12/2026 - 12/2027 | Trần KPI: 150% | Phân quyền theo Chức danh
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. BẢNG DANH MỤC VAI TRÒ, NHÂN SỰ & KỲ BÁO CÁO
CREATE TABLE IF NOT EXISTS public.job_roles (
    code VARCHAR(50) PRIMARY KEY,
    title VARCHAR(100) NOT NULL,
    employment_type VARCHAR(30) NOT NULL CHECK (employment_type IN ('full_time', 'collaborator', 'manager')),
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    role_code VARCHAR(50) NOT NULL REFERENCES public.job_roles(code),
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

-- 2. CẤU HÌNH TIÊU CHÍ & CHỈ TIÊU KPI
CREATE TABLE IF NOT EXISTS public.kpi_definitions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    role_code VARCHAR(50) NOT NULL REFERENCES public.job_roles(code) ON DELETE CASCADE,
    metric_code VARCHAR(60) UNIQUE NOT NULL,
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

CREATE TABLE IF NOT EXISTS public.kpi_monthly_targets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    period_month DATE NOT NULL REFERENCES public.reporting_periods(period_month) ON DELETE CASCADE,
    kpi_id UUID NOT NULL REFERENCES public.kpi_definitions(id) ON DELETE CASCADE,
    target_value NUMERIC(18,4) NOT NULL CHECK (target_value > 0),
    updated_by UUID REFERENCES public.profiles(id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (period_month, kpi_id)
);

-- 3. BẢNG NHẬT KÝ NGHIỆP VỤ HÀNG NGÀY
CREATE TABLE IF NOT EXISTS public.content_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    created_by UUID REFERENCES public.profiles(id),
    publish_date DATE NOT NULL,
    period_month DATE GENERATED ALWAYS AS (
        MAKE_DATE(EXTRACT(YEAR FROM publish_date)::INT, EXTRACT(MONTH FROM publish_date)::INT, 1)
    ) STORED,
    task_category VARCHAR(80) NOT NULL CHECK (
        task_category IN (
            'Bài đăng Social / Zalo / Web',
            'Kịch bản video / Bài PR B2B',
            'Tương tác tự nhiên / Seeding'
        )
    ),
    title TEXT NOT NULL,
    channel VARCHAR(50) NOT NULL CHECK (
        channel IN ('Facebook', 'TikTok', 'Zalo OA', 'Website', 'Instagram', 'Group Seeding')
    ),
    views_or_interactions BIGINT NOT NULL DEFAULT 0 CHECK (views_or_interactions >= 0),
    status VARCHAR(30) NOT NULL DEFAULT 'Đã đăng' CHECK (
        status IN ('Đã đăng', 'Đang duyệt', 'Đang viết')
    ),
    post_url TEXT,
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
    task_category VARCHAR(80) NOT NULL CHECK (
        task_category IN (
            'Video Short-form (TikTok/Reels)',
            'Video Ads / Review B2B'
        )
    ),
    video_title TEXT NOT NULL,
    channel VARCHAR(50) NOT NULL CHECK (
        channel IN ('TikTok', 'Facebook Reels', 'YouTube Shorts', 'Ads Campaign')
    ),
    actual_views BIGINT NOT NULL DEFAULT 0 CHECK (actual_views >= 0),
    is_viral BOOLEAN GENERATED ALWAYS AS (actual_views >= 10000) STORED,
    status VARCHAR(30) NOT NULL DEFAULT 'Hoàn thiện' CHECK (
        status IN ('Hoàn thiện', 'Đang chỉnh sửa', 'Chờ duyệt')
    ),
    video_url TEXT,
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
    campaign_channel VARCHAR(100) NOT NULL CHECK (
        campaign_channel IN (
            'Facebook Mess - Sỉ Cà Phê',
            'Facebook Lead - Mở Quán',
            'TikTok Ads - Hạt Rang Xay',
            'Google Search - B2B Roastery',
            'Shopee Ads - Gian Hàng Chính Hãng'
        )
    ),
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
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_content_logs_period ON public.content_logs(period_month, status);
CREATE INDEX IF NOT EXISTS idx_video_logs_period ON public.video_logs(period_month, status);
CREATE INDEX IF NOT EXISTS idx_ads_daily_logs_period ON public.ads_daily_logs(period_month, campaign_channel);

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

-- 4. VIEWS TÍNH TOÁN KPI TỰ ĐỘNG & DASHBOARD TỔNG HỢP
CREATE OR REPLACE VIEW public.v_monthly_raw_metrics AS
WITH content_agg AS (
    SELECT
        period_month,
        COUNT(*) FILTER (WHERE task_category = 'Bài đăng Social / Zalo / Web' AND status = 'Đã đăng') AS posts_published,
        COUNT(*) FILTER (WHERE task_category = 'Kịch bản video / Bài PR B2B' AND status = 'Đã đăng') AS scripts_completed,
        COALESCE(SUM(views_or_interactions) FILTER (WHERE task_category = 'Tương tác tự nhiên / Seeding'), 0) AS seeding_interactions,
        CASE WHEN COUNT(*) > 0
            THEN COUNT(*) FILTER (WHERE status = 'Đã đăng')::NUMERIC / COUNT(*)::NUMERIC
            ELSE 0
        END AS on_time_rate
    FROM public.content_logs
    GROUP BY period_month
),
video_agg AS (
    SELECT
        period_month,
        COUNT(*) FILTER (WHERE task_category = 'Video Short-form (TikTok/Reels)' AND status = 'Hoàn thiện') AS short_videos_done,
        COUNT(*) FILTER (WHERE task_category = 'Video Ads / Review B2B' AND status = 'Hoàn thiện') AS ads_videos_done,
        COUNT(*) FILTER (WHERE status = 'Hoàn thiện') AS total_videos_done,
        COALESCE(SUM(actual_views), 0) AS total_video_views,
        COUNT(*) FILTER (WHERE is_viral = TRUE) AS viral_clips_count,
        CASE WHEN COUNT(*) > 0
            THEN COUNT(*) FILTER (WHERE status = 'Hoàn thiện')::NUMERIC / COUNT(*)::NUMERIC
            ELSE 0
        END AS on_time_rate
    FROM public.video_logs
    GROUP BY period_month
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
        END AS avg_roas
    FROM public.ads_daily_logs
    GROUP BY period_month
)
SELECT
    rp.period_month,
    rp.period_label,
    COALESCE(c.posts_published, 0) AS content_posts,
    COALESCE(c.scripts_completed, 0) AS content_scripts,
    COALESCE(c.seeding_interactions, 0) AS content_seeding,
    COALESCE(c.on_time_rate, 0) AS content_ontime_rate,
    COALESCE(v.short_videos_done, 0) AS video_short_done,
    COALESCE(v.ads_videos_done, 0) AS video_ads_done,
    COALESCE(v.total_videos_done, 0) AS video_total_done,
    COALESCE(v.total_video_views, 0) AS video_total_views,
    COALESCE(v.viral_clips_count, 0) AS video_viral_clips,
    COALESCE(v.on_time_rate, 0) AS video_ontime_rate,
    COALESCE(a.total_ad_spend, 0) AS ads_spend,
    COALESCE(a.total_mess, 0) AS ads_mess,
    COALESCE(a.total_leads, 0) AS ads_leads,
    COALESCE(a.avg_cpl, 0) AS ads_avg_cpl,
    COALESCE(a.conversion_revenue, 0) AS conversion_revenue,
    COALESCE(a.ecommerce_revenue, 0) AS ecommerce_revenue,
    COALESCE(a.total_marketing_revenue, 0) AS total_marketing_revenue,
    COALESCE(a.avg_roas, 0) AS ads_avg_roas
FROM public.reporting_periods rp
LEFT JOIN content_agg c ON c.period_month = rp.period_month
LEFT JOIN video_agg v ON v.period_month = rp.period_month
LEFT JOIN ads_agg a ON a.period_month = rp.period_month;

CREATE OR REPLACE VIEW public.v_kpi_monthly_scorecard AS
WITH actual_mapped AS (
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
            ELSE 0
        END AS actual_value
    FROM public.v_monthly_raw_metrics m
    CROSS JOIN public.kpi_definitions kd
    JOIN public.job_roles jr ON jr.code = kd.role_code
    JOIN public.kpi_monthly_targets kt ON kt.kpi_id = kd.id AND kt.period_month = m.period_month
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
SELECT
    period_month,
    period_label,
    role_code,
    role_title,
    SUM(weight) AS total_weight,
    ROUND(SUM(weighted_score), 4) AS total_kpi_score,
    CASE
        WHEN SUM(weighted_score) >= 0.90 THEN 'Xuất sắc'
        WHEN SUM(weighted_score) >= 0.75 THEN 'Đạt yêu cầu'
        ELSE 'Cần cải thiện'
    END AS rating_label
FROM public.v_kpi_monthly_scorecard
GROUP BY period_month, period_label, role_code, role_title;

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
    tk.team_avg_kpi_score,
    CASE
        WHEN tk.team_avg_kpi_score >= 0.90 THEN 'Xuất sắc'
        WHEN tk.team_avg_kpi_score >= 0.75 THEN 'Đạt yêu cầu'
        ELSE 'Cần cải thiện'
    END AS team_rating,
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
JOIN team_kpi tk ON tk.period_month = r.period_month
ORDER BY r.period_month;

-- 5. RLS & REALTIME
ALTER TABLE public.job_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reporting_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kpi_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kpi_monthly_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ads_daily_logs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS VARCHAR AS $$
    SELECT role_code FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER STABLE;

DROP POLICY IF EXISTS "read_all_authenticated_roles" ON public.job_roles;
CREATE POLICY "read_all_authenticated_roles" ON public.job_roles FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "read_all_authenticated_profiles" ON public.profiles;
CREATE POLICY "read_all_authenticated_profiles" ON public.profiles FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "read_all_authenticated_periods" ON public.reporting_periods;
CREATE POLICY "read_all_authenticated_periods" ON public.reporting_periods FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "read_all_authenticated_kpi_defs" ON public.kpi_definitions;
CREATE POLICY "read_all_authenticated_kpi_defs" ON public.kpi_definitions FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "read_all_authenticated_targets" ON public.kpi_monthly_targets;
CREATE POLICY "read_all_authenticated_targets" ON public.kpi_monthly_targets FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "manager_manage_targets" ON public.kpi_monthly_targets;
CREATE POLICY "manager_manage_targets" ON public.kpi_monthly_targets
    FOR ALL TO authenticated
    USING (public.current_user_role() = 'marketing_manager')
    WITH CHECK (public.current_user_role() = 'marketing_manager');

DROP POLICY IF EXISTS "manager_manage_periods" ON public.reporting_periods;
CREATE POLICY "manager_manage_periods" ON public.reporting_periods
    FOR ALL TO authenticated
    USING (public.current_user_role() = 'marketing_manager')
    WITH CHECK (public.current_user_role() = 'marketing_manager');

DROP POLICY IF EXISTS "read_content_logs" ON public.content_logs;
CREATE POLICY "read_content_logs" ON public.content_logs FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "write_content_logs" ON public.content_logs;
CREATE POLICY "write_content_logs" ON public.content_logs
    FOR ALL TO authenticated
    USING (public.current_user_role() IN ('content_marketing', 'marketing_manager'))
    WITH CHECK (public.current_user_role() IN ('content_marketing', 'marketing_manager'));

DROP POLICY IF EXISTS "read_video_logs" ON public.video_logs;
CREATE POLICY "read_video_logs" ON public.video_logs FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "write_video_logs" ON public.video_logs;
CREATE POLICY "write_video_logs" ON public.video_logs
    FOR ALL TO authenticated
    USING (public.current_user_role() IN ('video_editor', 'marketing_manager'))
    WITH CHECK (public.current_user_role() IN ('video_editor', 'marketing_manager'));

DROP POLICY IF EXISTS "read_ads_logs" ON public.ads_daily_logs;
CREATE POLICY "read_ads_logs" ON public.ads_daily_logs FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "write_ads_logs" ON public.ads_daily_logs;
CREATE POLICY "write_ads_logs" ON public.ads_daily_logs
    FOR ALL TO authenticated
    USING (public.current_user_role() IN ('performance_ads', 'marketing_manager'))
    WITH CHECK (public.current_user_role() IN ('performance_ads', 'marketing_manager'));

GRANT SELECT ON public.v_monthly_raw_metrics TO authenticated;
GRANT SELECT ON public.v_kpi_monthly_scorecard TO authenticated;
GRANT SELECT ON public.v_role_monthly_summary TO authenticated;
GRANT SELECT ON public.v_marketing_executive_dashboard TO authenticated;

DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.content_logs; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.video_logs; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.ads_daily_logs; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 6. SEED DATA
INSERT INTO public.job_roles (code, title, employment_type, description) VALUES
('marketing_manager', 'Marketing Manager', 'manager', 'Quản lý toàn bộ phòng Marketing Voido Coffee Roaster'),
('content_marketing', 'Content Marketing', 'full_time', 'Phụ trách bài đăng Social/Zalo/Web, kịch bản B2B và Seeding'),
('video_editor',      'Video Editor',      'collaborator', 'CTV Edit Video Short-form & Video Ads/Review B2B'),
('performance_ads',   'Performance Ads',   'full_time', 'Phụ trách quảng cáo Mess, Lead, Doanh thu chuyển đổi & Shopee TMĐT')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.reporting_periods (period_month)
SELECT GENERATE_SERIES('2026-12-01'::DATE, '2027-12-01'::DATE, '1 month'::INTERVAL)::DATE
ON CONFLICT (period_month) DO NOTHING;

INSERT INTO public.kpi_definitions (role_code, metric_code, metric_name, unit, weight, direction, sort_order, notes) VALUES
('content_marketing', 'CNT_POSTS',    'Số lượng bài đăng trong tháng (Social/Zalo/Web)', 'Bài',      0.35, 'higher_is_better', 1, 'Tính bài trạng thái Đã đăng'),
('content_marketing', 'CNT_SCRIPTS',  'Kịch bản video / bài PR B2B hoàn thiện',          'Kịch bản', 0.35, 'higher_is_better', 2, 'Tính kịch bản trạng thái Đã đăng'),
('content_marketing', 'CNT_SEEDING',  'Tổng lượt tương tác / Seeding tự nhiên',          'Lượt',     0.20, 'higher_is_better', 3, 'Cộng dồn tương tác Seeding'),
('content_marketing', 'CNT_ONTIME',   'Tỷ lệ hoàn thành bài đúng tiến độ (Đã đăng)',     '%',        0.10, 'higher_is_better', 4, 'Số bài Đã đăng / Tổng task giao'),
('video_editor',      'VID_SHORT',    'Số lượng Video Short-form hoàn thiện (TikTok/Reels)', 'Video', 0.45, 'higher_is_better', 1, 'Trạng thái Hoàn thiện'),
('video_editor',      'VID_ADS_B2B',  'Số lượng Video Ads / Review B2B hoàn thiện',          'Video', 0.20, 'higher_is_better', 2, 'Trạng thái Hoàn thiện'),
('video_editor',      'VID_VIRAL',    'Số clip viral đạt mốc >= 10,000 Views',               'Clip',  0.20, 'higher_is_better', 3, 'Đếm clip có actual_views >= 10000'),
('video_editor',      'VID_ONTIME',   'Tỷ lệ bàn giao Video hoàn thiện đúng hạn',            '%',     0.15, 'higher_is_better', 4, 'Số clip Hoàn thiện / Tổng clip giao'),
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

INSERT INTO public.content_logs (publish_date, task_category, title, channel, views_or_interactions, status) VALUES
('2026-12-01', 'Bài đăng Social / Zalo / Web', 'Giới thiệu dòng Cà phê Đặc sản Arabica Cầu Đất - Voido Roastery', 'Facebook', 4200, 'Đã đăng'),
('2026-12-02', 'Kịch bản video / Bài PR B2B', 'Kịch bản Reel: Nghệ thuật rang mộc Espresso Roast Voido Coffee', 'TikTok', 1, 'Đã đăng'),
('2026-12-03', 'Bài đăng Social / Zalo / Web', 'Bài viết cẩm nang: Phân biệt Fine Robusta và Robusta truyền thống', 'Website', 3100, 'Đã đăng'),
('2026-12-04', 'Tương tác tự nhiên / Seeding', 'Seeding giải đáp thắc mắc về cà phê pha máy tại Cộng đồng Barista VN', 'Group Seeding', 1500, 'Đã đăng'),
('2026-12-05', 'Bài đăng Social / Zalo / Web', 'Thông báo chương trình tặng mẫu thử hạt rang cho quán cà phê mở mới', 'Zalo OA', 2800, 'Đã đăng'),
('2026-12-06', 'Kịch bản video / Bài PR B2B', 'Kịch bản Video B2B: Quy trình kiểm soát độ ẩm hạt nhân xanh tại Voido', 'Facebook', 1, 'Đã đăng'),
('2027-01-05', 'Bài đăng Social / Zalo / Web', 'Tổng kết sự kiện Workshop Cupping cà phê Voido Coffee', 'Facebook', 5100, 'Đã đăng'),
('2027-01-10', 'Kịch bản video / Bài PR B2B', 'Kịch bản Video Viral: Một ngày làm việc của thợ rang Voido Roaster', 'TikTok', 1, 'Đã đăng');

INSERT INTO public.video_logs (delivery_date, task_category, video_title, channel, actual_views, status) VALUES
('2026-12-01', 'Video Short-form (TikTok/Reels)', 'Clip 01 - Hướng dẫn pour over V60 đúng chuẩn Voido', 'TikTok', 15200, 'Hoàn thiện'),
('2026-12-02', 'Video Ads / Review B2B', 'Clip 02 - Giới thiệu gói cung cấp cà phê mộc cho quán', 'Ads Campaign', 8500, 'Hoàn thiện'),
('2026-12-03', 'Video Short-form (TikTok/Reels)', 'Clip 03 - Thử thách phân biệt 3 loại hạt rang mộc', 'Facebook Reels', 11400, 'Hoàn thiện'),
('2026-12-04', 'Video Short-form (TikTok/Reels)', 'Clip 04 - Âm thanh First Crack khi rang cà phê', 'YouTube Shorts', 21500, 'Hoàn thiện'),
('2026-12-05', 'Video Short-form (TikTok/Reels)', 'Clip 05 - Tip bảo quản hạt cà phê không mất mùi', 'TikTok', 9800, 'Hoàn thiện'),
('2026-12-06', 'Video Ads / Review B2B', 'Clip 06 - Feedback khách hàng dùng máy pha & cà phê Voido', 'Ads Campaign', 12600, 'Hoàn thiện'),
('2027-01-05', 'Video Short-form (TikTok/Reels)', 'Clip 07 - Nghệ thuật vẽ Latte Art hình lá Rosetta', 'TikTok', 18900, 'Hoàn thiện'),
('2027-01-10', 'Video Short-form (TikTok/Reels)', 'Clip 08 - Câu chuyện nguồn gốc hạt Robusta Lâm Đồng', 'Facebook Reels', 14200, 'Hoàn thiện');

INSERT INTO public.ads_daily_logs (ad_date, campaign_channel, ad_spend, mess_count, lead_count, conversion_revenue, ecommerce_revenue) VALUES
('2026-12-01', 'Facebook Mess - Sỉ Cà Phê',          1800000, 52, 21, 12500000, 0),
('2026-12-02', 'Facebook Lead - Mở Quán',           2200000, 45, 25, 18000000, 0),
('2026-12-03', 'TikTok Ads - Hạt Rang Xay',         1500000, 68, 18,  9200000, 0),
('2026-12-04', 'Google Search - B2B Roastery',      2500000, 38, 28, 24000000, 0),
('2026-12-05', 'Facebook Mess - Sỉ Cà Phê',          1900000, 58, 20, 14000000, 0),
('2026-12-06', 'Facebook Lead - Mở Quán',           2100000, 48, 22, 16500000, 0),
('2026-12-07', 'Shopee Ads - Gian Hàng Chính Hãng', 1600000, 18,  8,        0, 24500000),
('2026-12-08', 'Shopee Ads - Gian Hàng Chính Hãng', 1400000, 15,  6,        0, 19800000),
('2027-01-05', 'Facebook Mess - Sỉ Cà Phê',          2000000, 50, 19, 11000000, 0),
('2027-01-10', 'Google Search - B2B Roastery',      2400000, 35, 24, 20500000, 0),
('2027-01-12', 'Shopee Ads - Gian Hàng Chính Hãng', 1500000, 12,  5,        0, 16500000);
