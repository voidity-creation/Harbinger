-- =====================================================================
-- BazaarPulse database · 02_actors.sql               Owner: Person A
-- HOLDER (businesses that keep stock) and USER (people who log in).
-- Both specializations are disjoint, so they are mapped with
-- Step 8C: one table + a type attribute (+ subclass-only columns).
-- =====================================================================

-- HOLDER  d, total → COLD_STORAGE | IMPORTER | WHOLESALER | RETAILER   (Step 8C)
-- located_in DISTRICT (1:N, Step 4)
CREATE TABLE holders (
    holder_id       BIGINT        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name            VARCHAR(120)  NOT NULL,
    licence_no      VARCHAR(40)   NOT NULL UNIQUE,
    holder_type     VARCHAR(20)   NOT NULL
                    CHECK (holder_type IN ('cold_storage', 'importer', 'wholesaler', 'retailer')),
    -- Address (composite → leaf components only, Step 1)
    address_line    VARCHAR(200),
    district_id     SMALLINT      NOT NULL
                    REFERENCES districts(district_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    phone           VARCHAR(20),
    is_verified     BOOLEAN       NOT NULL DEFAULT FALSE,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    -- Subclass-only attributes (NULL for other types)
    capacity_t      NUMERIC(12,2) CHECK (capacity_t > 0),       -- COLD_STORAGE
    bin_no          VARCHAR(30),                                 -- IMPORTER (business ID no.)
    market_name     VARCHAR(80),                                 -- WHOLESALER (e.g. Karwan Bazar)
    shop_size       VARCHAR(10)   CHECK (shop_size IN ('small', 'medium', 'large')),  -- RETAILER
    CHECK (capacity_t  IS NULL OR holder_type = 'cold_storage'),
    CHECK (bin_no      IS NULL OR holder_type = 'importer'),
    CHECK (market_name IS NULL OR holder_type = 'wholesaler'),
    CHECK (shop_size   IS NULL OR holder_type = 'retailer')
);

-- USER  d, total → REGULATOR | TRADER | ADMIN   (Step 8C)
-- TRADER works_for HOLDER (N:1, Step 4)
-- REGULATOR assigned_to DIVISION (N:1, optional; NULL = national view)
CREATE TABLE users (
    user_id         BIGINT        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name       VARCHAR(100)  NOT NULL,
    email           VARCHAR(120)  NOT NULL UNIQUE,
    password_hash   VARCHAR(200)  NOT NULL,                      -- never store plain passwords
    phone           VARCHAR(20),
    user_type       VARCHAR(20)   NOT NULL
                    CHECK (user_type IN ('regulator', 'trader', 'admin')),
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    -- REGULATOR-only
    agency          VARCHAR(60),                                 -- e.g. Ministry of Commerce, TCB, DNCRP
    designation     VARCHAR(60),
    division_id     SMALLINT      REFERENCES divisions(division_id) ON UPDATE CASCADE ON DELETE SET NULL,
    -- TRADER-only
    holder_id       BIGINT        REFERENCES holders(holder_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    CHECK (user_type <> 'trader'    OR holder_id IS NOT NULL),   -- every trader works for a holder
    CHECK (user_type =  'trader'    OR holder_id IS NULL),
    CHECK (user_type =  'regulator' OR (agency IS NULL AND designation IS NULL AND division_id IS NULL))
);
