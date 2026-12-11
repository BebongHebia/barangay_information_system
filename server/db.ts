import Database from 'better-sqlite3';
import fs from 'fs';
import mysql from 'mysql2/promise';
import path from 'path';

export interface RunResult {
  changes: number;
  lastInsertRowid: number;
}

export interface QueryExecutor {
  get<T = Record<string, any>>(sql: string, ...params: unknown[]): Promise<T | undefined>;
  all<T = Record<string, any>>(sql: string, ...params: unknown[]): Promise<T[]>;
  run(sql: string, ...params: unknown[]): Promise<RunResult>;
}

const explicitClient = (process.env.DB_CLIENT || '').trim().toLowerCase();
const hasExplicitMysqlEnv = Boolean(
  (process.env.MYSQL_HOST || '').trim() &&
    (process.env.MYSQL_USER || '').trim() &&
    (process.env.MYSQL_DATABASE || '').trim()
);

export const DB_CLIENT: 'mysql' | 'sqlite' =
  explicitClient === 'mysql' || (explicitClient !== 'sqlite' && hasExplicitMysqlEnv)
    ? 'mysql'
    : 'sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const DB_PATH = path.join(DATA_DIR, 'bmis.sqlite');

let sqliteInstance: Database.Database | null = null;
let mysqlPool: mysql.Pool | null = null;
let initialized = false;

export function nowUtcDatetime(): string {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

export function todayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function isoDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

function normalizeParams(params: unknown[]): any[] {
  return params.map((p) => (p === undefined ? null : p));
}

function getMysqlConfig() {
  const host = (process.env.MYSQL_HOST || 'localhost').trim();
  const port = Number(process.env.MYSQL_PORT || 3306);
  const user = (process.env.MYSQL_USER || 'root').trim();
  const password = process.env.MYSQL_PASSWORD ?? '';
  const database = (process.env.MYSQL_DATABASE || 'bis_db').trim();

  if (!/^[a-zA-Z0-9_]+$/.test(database)) {
    throw new Error('Invalid MYSQL_DATABASE name. Only letters, numbers, and underscores are allowed.');
  }

  return { host, port: Number.isFinite(port) && port > 0 ? port : 3306, user, password, database };
}

function getSqlite(): Database.Database {
  if (!sqliteInstance) {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    sqliteInstance = new Database(DB_PATH);
    sqliteInstance.pragma('journal_mode = WAL');
    sqliteInstance.pragma('foreign_keys = ON');
  }
  return sqliteInstance;
}

function getPool(): mysql.Pool {
  if (!mysqlPool) {
    throw new Error('MySQL pool has not been initialized. Call initDatabase() first.');
  }
  return mysqlPool;
}

function wrapMysqlConnection(conn: mysql.PoolConnection): QueryExecutor {
  return {
    async get<T = Record<string, any>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
      const [rows] = await conn.execute<mysql.RowDataPacket[]>(sql, normalizeParams(params));
      return (rows as unknown as T[])[0];
    },
    async all<T = Record<string, any>>(sql: string, ...params: unknown[]): Promise<T[]> {
      const [rows] = await conn.execute<mysql.RowDataPacket[]>(sql, normalizeParams(params));
      return rows as unknown as T[];
    },
    async run(sql: string, ...params: unknown[]): Promise<RunResult> {
      const [result] = await conn.execute<mysql.ResultSetHeader>(sql, normalizeParams(params));
      return {
        changes: Number(result.affectedRows || 0),
        lastInsertRowid: Number(result.insertId || 0),
      };
    },
  };
}

function wrapSqlite(s: Database.Database): QueryExecutor {
  return {
    async get<T = Record<string, any>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
      return s.prepare(sql).get(...normalizeParams(params)) as T | undefined;
    },
    async all<T = Record<string, any>>(sql: string, ...params: unknown[]): Promise<T[]> {
      return s.prepare(sql).all(...normalizeParams(params)) as T[];
    },
    async run(sql: string, ...params: unknown[]): Promise<RunResult> {
      const info = s.prepare(sql).run(...normalizeParams(params));
      return {
        changes: Number(info.changes || 0),
        lastInsertRowid: Number(info.lastInsertRowid || 0),
      };
    },
  };
}

export const db: QueryExecutor & {
  client: 'mysql' | 'sqlite';
  transaction<T>(fn: (tx: QueryExecutor) => Promise<T>): Promise<T>;
} = {
  client: DB_CLIENT,
  async get<T = Record<string, any>>(sql: string, ...params: unknown[]): Promise<T | undefined> {
    if (DB_CLIENT === 'mysql') {
      const [rows] = await getPool().execute<mysql.RowDataPacket[]>(sql, normalizeParams(params));
      return (rows as unknown as T[])[0];
    }
    return getSqlite().prepare(sql).get(...normalizeParams(params)) as T | undefined;
  },
  async all<T = Record<string, any>>(sql: string, ...params: unknown[]): Promise<T[]> {
    if (DB_CLIENT === 'mysql') {
      const [rows] = await getPool().execute<mysql.RowDataPacket[]>(sql, normalizeParams(params));
      return rows as unknown as T[];
    }
    return getSqlite().prepare(sql).all(...normalizeParams(params)) as T[];
  },
  async run(sql: string, ...params: unknown[]): Promise<RunResult> {
    if (DB_CLIENT === 'mysql') {
      const [result] = await getPool().execute<mysql.ResultSetHeader>(sql, normalizeParams(params));
      return {
        changes: Number(result.affectedRows || 0),
        lastInsertRowid: Number(result.insertId || 0),
      };
    }
    const info = getSqlite().prepare(sql).run(...normalizeParams(params));
    return {
      changes: Number(info.changes || 0),
      lastInsertRowid: Number(info.lastInsertRowid || 0),
    };
  },
  async transaction<T>(fn: (tx: QueryExecutor) => Promise<T>): Promise<T> {
    if (DB_CLIENT === 'mysql') {
      const conn = await getPool().getConnection();
      try {
        await conn.beginTransaction();
        const result = await fn(wrapMysqlConnection(conn));
        await conn.commit();
        return result;
      } catch (err) {
        try {
          await conn.rollback();
        } catch {
          // ignore rollback error
        }
        throw err;
      } finally {
        conn.release();
      }
    }

    const s = getSqlite();
    s.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(wrapSqlite(s));
      s.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        s.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  },
};

export async function ensureSystemSettingsRow(executor: QueryExecutor = db): Promise<void> {
  if (DB_CLIENT === 'mysql') {
    await executor.run('INSERT IGNORE INTO systemSettings (id, updatedAt) VALUES (1, ?)', nowUtcDatetime());
  } else {
    await executor.run('INSERT OR IGNORE INTO systemSettings (id, updatedAt) VALUES (1, ?)', nowUtcDatetime());
  }
}

const MYSQL_DDL_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    complete_name VARCHAR(160) NOT NULL,
    contact VARCHAR(60) NOT NULL DEFAULT '',
    role VARCHAR(40) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'Active',
    username VARCHAR(64) NOT NULL,
    passwordHash VARCHAR(255) NOT NULL,
    createdAt VARCHAR(32) NOT NULL DEFAULT '',
    UNIQUE KEY uq_users_username (username),
    CONSTRAINT chk_users_role CHECK (role IN (
      'Admin',
      'Clerk',
      'Survey Personnel',
      'Treasurer',
      'Barangay Responder',
      'Barangay Health Worker'
    )),
    CONSTRAINT chk_users_status CHECK (status IN ('Active', 'Inactive'))
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS sessions (
    tokenHash VARCHAR(128) PRIMARY KEY,
    userId INT NOT NULL,
    targetSystem VARCHAR(32) NOT NULL DEFAULT 'admin',
    expiresAt VARCHAR(32) NOT NULL,
    createdAt VARCHAR(32) NOT NULL DEFAULT '',
    INDEX idx_sessions_user (userId),
    CONSTRAINT fk_sessions_user FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS household (
    id INT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(32) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Active',
    address VARCHAR(255) NOT NULL,
    \`long\` DOUBLE NOT NULL,
    latt DOUBLE NOT NULL,
    lastName VARCHAR(100) NOT NULL,
    UNIQUE KEY uq_household_code (code)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS residents (
    id INT AUTO_INCREMENT PRIMARY KEY,
    firstName VARCHAR(100) NOT NULL,
    middleName VARCHAR(100) NOT NULL DEFAULT '',
    lastName VARCHAR(100) NOT NULL,
    sex VARCHAR(16) NOT NULL,
    bday VARCHAR(20) NOT NULL,
    birthPlace VARCHAR(140) NOT NULL DEFAULT '',
    bloodType VARCHAR(16) NOT NULL DEFAULT 'Unknown',
    civilStatus VARCHAR(40) NOT NULL DEFAULT 'Single',
    citizenship VARCHAR(60) NOT NULL DEFAULT 'Filipino',
    religion VARCHAR(80) NOT NULL DEFAULT '',
    height VARCHAR(32) NOT NULL DEFAULT '',
    weight VARCHAR(32) NOT NULL DEFAULT '',
    fatherName VARCHAR(140) NOT NULL DEFAULT '',
    motherMaidenName VARCHAR(140) NOT NULL DEFAULT '',
    educationalAttainment VARCHAR(100) NOT NULL DEFAULT '',
    code VARCHAR(32) NOT NULL,
    houseHoldCode VARCHAR(32) NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Active',
    isPWD TINYINT(1) NOT NULL DEFAULT 0,
    isIPMember TINYINT(1) NOT NULL DEFAULT 0,
    resType VARCHAR(24) NOT NULL DEFAULT 'Resident',
    photoFile VARCHAR(255) NULL,
    UNIQUE KEY uq_residents_code (code),
    INDEX idx_residents_hh (houseHoldCode),
    CONSTRAINT chk_residents_sex CHECK (sex IN ('Male', 'Female')),
    CONSTRAINT chk_residents_type CHECK (resType IN ('Resident', 'Non-Resident')),
    CONSTRAINT fk_residents_hh FOREIGN KEY (houseHoldCode) REFERENCES household(code) ON DELETE SET NULL ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS addresses (
    id INT AUTO_INCREMENT PRIMARY KEY,
    bldg_no VARCHAR(60) NOT NULL DEFAULT '',
    street_purok VARCHAR(160) NOT NULL,
    barangay VARCHAR(100) NOT NULL DEFAULT 'Barangay San Isidro',
    cityMunicipal VARCHAR(100) NOT NULL DEFAULT 'Calauan',
    Province VARCHAR(100) NOT NULL DEFAULT 'Laguna',
    residentCode VARCHAR(32) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'Current',
    recordedAt VARCHAR(32) NOT NULL DEFAULT '',
    INDEX idx_addresses_res (residentCode),
    CONSTRAINT chk_addresses_status CHECK (status IN ('Current', 'Previous')),
    CONSTRAINT fk_addresses_res FOREIGN KEY (residentCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS educationHistory (
    id INT AUTO_INCREMENT PRIMARY KEY,
    level VARCHAR(80) NOT NULL,
    schoolName VARCHAR(160) NOT NULL,
    schoolAddress VARCHAR(160) NOT NULL DEFAULT '',
    yearGraduated VARCHAR(20) NOT NULL DEFAULT '',
    residentCode VARCHAR(32) NOT NULL,
    INDEX idx_edu_res (residentCode),
    CONSTRAINT fk_edu_res FOREIGN KEY (residentCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS jobs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    jobDescription VARCHAR(160) NOT NULL,
    residentCode VARCHAR(32) NOT NULL,
    companyAgency VARCHAR(160) NOT NULL DEFAULT '',
    status VARCHAR(20) NOT NULL DEFAULT 'Current',
    startedAt VARCHAR(32) NOT NULL DEFAULT '',
    INDEX idx_jobs_res (residentCode),
    CONSTRAINT chk_jobs_status CHECK (status IN ('Current', 'Previous')),
    CONSTRAINT fk_jobs_res FOREIGN KEY (residentCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS staffOfficial (
    id INT AUTO_INCREMENT PRIMARY KEY,
    resCode VARCHAR(32) NOT NULL,
    position VARCHAR(100) NOT NULL,
    committee VARCHAR(160) NOT NULL DEFAULT '',
    code VARCHAR(32) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'Active',
    UNIQUE KEY uq_official_code (code),
    INDEX idx_official_res (resCode),
    CONSTRAINT chk_official_status CHECK (status IN ('Active', 'Inactive')),
    CONSTRAINT fk_official_res FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS documents (
    id INT AUTO_INCREMENT PRIMARY KEY,
    docCode VARCHAR(32) NOT NULL,
    document VARCHAR(160) NOT NULL,
    templateFile VARCHAR(255) NULL,
    templateOriginalName VARCHAR(255) NULL,
    amount DOUBLE NOT NULL DEFAULT 0,
    description VARCHAR(500) NOT NULL DEFAULT '',
    UNIQUE KEY uq_documents_code (docCode)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS requests (
    id INT AUTO_INCREMENT PRIMARY KEY,
    docCode VARCHAR(32) NOT NULL,
    resCode VARCHAR(32) NOT NULL,
    purposeType VARCHAR(100) NOT NULL DEFAULT 'General',
    purpose VARCHAR(300) NOT NULL DEFAULT '',
    requestStatus VARCHAR(40) NOT NULL DEFAULT 'Pending Payment',
    attendingClerk INT NULL,
    attendingClerkLabel VARCHAR(160) NOT NULL DEFAULT '',
    isBypass TINYINT(1) NOT NULL DEFAULT 0,
    bypassReason VARCHAR(300) NOT NULL DEFAULT '',
    onDutyOfficial VARCHAR(32) NULL,
    cedulaNo VARCHAR(60) NULL,
    cedulaBypassed TINYINT(1) NOT NULL DEFAULT 0,
    status VARCHAR(32) NOT NULL DEFAULT 'Active',
    reqCode VARCHAR(32) NOT NULL,
    validity VARCHAR(32) NOT NULL,
    createdAt VARCHAR(32) NOT NULL DEFAULT '',
    UNIQUE KEY uq_requests_code (reqCode),
    INDEX idx_requests_res (resCode),
    INDEX idx_requests_doc (docCode),
    CONSTRAINT fk_requests_doc FOREIGN KEY (docCode) REFERENCES documents(docCode) ON UPDATE CASCADE,
    CONSTRAINT fk_requests_res FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_requests_clerk FOREIGN KEY (attendingClerk) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT fk_requests_official FOREIGN KEY (onDutyOfficial) REFERENCES staffOfficial(code) ON DELETE SET NULL ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS payments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    reqCode VARCHAR(32) NOT NULL,
    orNo VARCHAR(60) NOT NULL,
    cedNo VARCHAR(60) NOT NULL DEFAULT '',
    amount DOUBLE NOT NULL,
    recieveBy VARCHAR(160) NOT NULL,
    paidAt VARCHAR(32) NOT NULL DEFAULT '',
    UNIQUE KEY uq_payments_req (reqCode),
    UNIQUE KEY uq_payments_or (orNo),
    CONSTRAINT fk_payments_req FOREIGN KEY (reqCode) REFERENCES requests(reqCode) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS cedulas (
    id INT AUTO_INCREMENT PRIMARY KEY,
    cedNo VARCHAR(60) NOT NULL,
    resCode VARCHAR(32) NOT NULL,
    amount DOUBLE NOT NULL,
    validity VARCHAR(32) NOT NULL,
    dateAcquired VARCHAR(32) NOT NULL,
    issuedBy VARCHAR(160) NOT NULL DEFAULT 'Office of the Treasurer',
    UNIQUE KEY uq_cedulas_no (cedNo),
    INDEX idx_cedulas_res (resCode),
    CONSTRAINT fk_cedulas_res FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS complaints (
    id INT AUTO_INCREMENT PRIMARY KEY,
    compCode VARCHAR(32) NOT NULL,
    complainant VARCHAR(160) NOT NULL,
    respondent VARCHAR(160) NOT NULL,
    description TEXT NOT NULL,
    issue VARCHAR(160) NOT NULL,
    status VARCHAR(40) NOT NULL DEFAULT 'Filed',
    verdict TEXT NOT NULL,
    verdictDate VARCHAR(32) NULL,
    createdAt VARCHAR(32) NOT NULL DEFAULT '',
    UNIQUE KEY uq_complaints_code (compCode)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS complaintStatus (
    id INT AUTO_INCREMENT PRIMARY KEY,
    compCode VARCHAR(32) NOT NULL,
    actions VARCHAR(160) NOT NULL,
    description TEXT NOT NULL,
    status VARCHAR(40) NOT NULL,
    loggedBy VARCHAR(160) NOT NULL DEFAULT 'Lupon Secretary',
    loggedAt VARCHAR(32) NOT NULL DEFAULT '',
    INDEX idx_complaint_status_code (compCode),
    CONSTRAINT fk_comp_status_code FOREIGN KEY (compCode) REFERENCES complaints(compCode) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS complaintSummons (
    id INT AUTO_INCREMENT PRIMARY KEY,
    summonCode VARCHAR(32) NOT NULL,
    compCode VARCHAR(32) NOT NULL,
    summonNo VARCHAR(80) NOT NULL DEFAULT '1st Summon',
    hearingDate VARCHAR(32) NOT NULL,
    hearingTime VARCHAR(40) NOT NULL DEFAULT '09:00',
    venue VARCHAR(240) NOT NULL DEFAULT 'Barangay Hall, Lupon Session Room',
    presidingOfficial VARCHAR(160) NOT NULL DEFAULT '',
    notes TEXT NOT NULL,
    issuedBy VARCHAR(160) NOT NULL DEFAULT 'Lupon Secretary',
    issuedAt VARCHAR(32) NOT NULL DEFAULT '',
    UNIQUE KEY uq_summon_code (summonCode),
    INDEX idx_complaint_summons_code (compCode),
    CONSTRAINT fk_comp_summons_code FOREIGN KEY (compCode) REFERENCES complaints(compCode) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS businessCategory (
    id INT AUTO_INCREMENT PRIMARY KEY,
    categoryName VARCHAR(120) NOT NULL,
    categoryCode VARCHAR(32) NOT NULL,
    UNIQUE KEY uq_biz_cat_code (categoryCode)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS businessRequirements (
    id INT AUTO_INCREMENT PRIMARY KEY,
    categoryCode VARCHAR(32) NOT NULL,
    requirements VARCHAR(200) NOT NULL,
    INDEX idx_biz_req_cat (categoryCode),
    CONSTRAINT fk_biz_req_cat FOREIGN KEY (categoryCode) REFERENCES businessCategory(categoryCode) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS businesses (
    id INT AUTO_INCREMENT PRIMARY KEY,
    resCode VARCHAR(32) NOT NULL,
    businessName VARCHAR(160) NOT NULL,
    description VARCHAR(500) NOT NULL DEFAULT '',
    address VARCHAR(255) NOT NULL,
    category VARCHAR(32) NOT NULL,
    productService VARCHAR(300) NOT NULL DEFAULT '',
    businessCode VARCHAR(32) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'Active',
    \`long\` DOUBLE NULL,
    latt DOUBLE NULL,
    checkedRequirements TEXT NOT NULL,
    UNIQUE KEY uq_businesses_code (businessCode),
    INDEX idx_businesses_cat (category),
    INDEX idx_businesses_res (resCode),
    CONSTRAINT fk_businesses_res FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_businesses_cat FOREIGN KEY (category) REFERENCES businessCategory(categoryCode) ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS activeBusiness (
    id INT AUTO_INCREMENT PRIMARY KEY,
    businessCode VARCHAR(32) NOT NULL,
    permitNo VARCHAR(60) NOT NULL,
    issuedAt VARCHAR(32) NOT NULL,
    validity VARCHAR(32) NOT NULL,
    closureIssuedAt VARCHAR(32) NULL,
    closureReason VARCHAR(500) NULL,
    UNIQUE KEY uq_active_biz_code (businessCode),
    CONSTRAINT fk_active_biz FOREIGN KEY (businessCode) REFERENCES businesses(businessCode) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS residentIds (
    id INT AUTO_INCREMENT PRIMARY KEY,
    cardCode VARCHAR(40) NOT NULL,
    resCode VARCHAR(32) NOT NULL,
    issuedAt VARCHAR(32) NOT NULL,
    expiryDate VARCHAR(32) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'Active',
    emergencyContact VARCHAR(160) NOT NULL DEFAULT '',
    emergencyPhone VARCHAR(60) NOT NULL DEFAULT '',
    renewalCount INT NOT NULL DEFAULT 0,
    issuedBy VARCHAR(160) NOT NULL DEFAULT 'Barangay Secretariat',
    UNIQUE KEY uq_res_ids_code (cardCode),
    INDEX idx_res_ids_res (resCode),
    CONSTRAINT chk_res_ids_status CHECK (status IN ('Active', 'Revoked')),
    CONSTRAINT fk_res_ids_res FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS basicMedRecs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    resCode VARCHAR(32) NOT NULL,
    allergies VARCHAR(500) NOT NULL DEFAULT 'None reported',
    chronicCondition VARCHAR(500) NOT NULL DEFAULT 'None reported',
    famMedHistory VARCHAR(500) NOT NULL DEFAULT 'None reported',
    currentMedication VARCHAR(500) NOT NULL DEFAULT 'None',
    updatedAt VARCHAR(32) NOT NULL DEFAULT '',
    UNIQUE KEY uq_basic_med_res (resCode),
    CONSTRAINT fk_basic_med_res FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS maintenance (
    id INT AUTO_INCREMENT PRIMARY KEY,
    resCode VARCHAR(32) NOT NULL,
    medicine VARCHAR(160) NOT NULL,
    medicationFor VARCHAR(160) NOT NULL,
    dosage VARCHAR(160) NOT NULL DEFAULT '',
    status VARCHAR(32) NOT NULL DEFAULT 'Active',
    INDEX idx_maint_res (resCode),
    CONSTRAINT fk_maint_res FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS vaccinationHistory (
    id INT AUTO_INCREMENT PRIMARY KEY,
    resCode VARCHAR(32) NOT NULL,
    dateVaccinated VARCHAR(32) NOT NULL,
    vaccine VARCHAR(160) NOT NULL,
    dose VARCHAR(80) NOT NULL DEFAULT '1st Dose',
    administeredBy VARCHAR(160) NOT NULL DEFAULT 'Barangay Health Center',
    INDEX idx_vax_res (resCode),
    CONSTRAINT fk_vax_res FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS hospitalizationHistory (
    id INT AUTO_INCREMENT PRIMARY KEY,
    resCode VARCHAR(32) NOT NULL,
    dateAdmit VARCHAR(32) NOT NULL,
    dateRelease VARCHAR(32) NOT NULL DEFAULT '',
    hospitalName VARCHAR(200) NOT NULL,
    diagnosis VARCHAR(320) NOT NULL DEFAULT '',
    INDEX idx_hosp_res (resCode),
    CONSTRAINT fk_hosp_res FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS systemSettings (
    id INT PRIMARY KEY,
    barangayName VARCHAR(160) NOT NULL DEFAULT 'Barangay San Isidro',
    systemTitle VARCHAR(200) NOT NULL DEFAULT 'Barangay Management Information System',
    municipality VARCHAR(120) NOT NULL DEFAULT 'Calauan',
    province VARCHAR(120) NOT NULL DEFAULT 'Laguna',
    region VARCHAR(140) NOT NULL DEFAULT 'Region IV-A (CALABARZON)',
    address VARCHAR(300) NOT NULL DEFAULT 'Purok 1, National Highway, Barangay San Isidro, Calauan, Laguna',
    zipCode VARCHAR(24) NOT NULL DEFAULT '4012',
    contactNo VARCHAR(100) NOT NULL DEFAULT '(049) 568-0142',
    email VARCHAR(160) NOT NULL DEFAULT 'brgy.sanisidro.calauan@gov.ph',
    officeHours VARCHAR(160) NOT NULL DEFAULT 'Monday - Friday, 8:00 AM - 5:00 PM',
    punongBarangay VARCHAR(160) NOT NULL DEFAULT 'Hon. Roberto M. Dela Cruz',
    tagline VARCHAR(400) NOT NULL DEFAULT 'Dedicated to unity, transparent local governance, and responsive public service for every household.',
    logoFile VARCHAR(255) NULL,
    updatedAt VARCHAR(32) NOT NULL DEFAULT '',
    CONSTRAINT chk_sys_settings_id CHECK (id = 1)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

const SQLITE_DDL = `
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    complete_name TEXT NOT NULL,
    contact TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL CHECK (role IN (
      'Admin',
      'Clerk',
      'Survey Personnel',
      'Treasurer',
      'Barangay Responder',
      'Barangay Health Worker'
    )),
    status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    passwordHash TEXT NOT NULL,
    createdAt TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    tokenHash TEXT PRIMARY KEY,
    userId INTEGER NOT NULL,
    targetSystem TEXT NOT NULL DEFAULT 'admin',
    expiresAt TEXT NOT NULL,
    createdAt TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS household (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'Active',
    address TEXT NOT NULL,
    \`long\` REAL NOT NULL,
    latt REAL NOT NULL,
    lastName TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS residents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    firstName TEXT NOT NULL,
    middleName TEXT NOT NULL DEFAULT '',
    lastName TEXT NOT NULL,
    sex TEXT NOT NULL CHECK (sex IN ('Male', 'Female')),
    bday TEXT NOT NULL,
    birthPlace TEXT NOT NULL DEFAULT '',
    bloodType TEXT NOT NULL DEFAULT 'Unknown',
    civilStatus TEXT NOT NULL DEFAULT 'Single',
    citizenship TEXT NOT NULL DEFAULT 'Filipino',
    religion TEXT NOT NULL DEFAULT '',
    height TEXT NOT NULL DEFAULT '',
    weight TEXT NOT NULL DEFAULT '',
    fatherName TEXT NOT NULL DEFAULT '',
    motherMaidenName TEXT NOT NULL DEFAULT '',
    educationalAttainment TEXT NOT NULL DEFAULT '',
    code TEXT NOT NULL UNIQUE,
    houseHoldCode TEXT NULL,
    status TEXT NOT NULL DEFAULT 'Active',
    isPWD INTEGER NOT NULL DEFAULT 0,
    isIPMember INTEGER NOT NULL DEFAULT 0,
    resType TEXT NOT NULL DEFAULT 'Resident' CHECK (resType IN ('Resident', 'Non-Resident')),
    photoFile TEXT NULL,
    FOREIGN KEY (houseHoldCode) REFERENCES household(code) ON DELETE SET NULL ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS addresses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bldg_no TEXT NOT NULL DEFAULT '',
    street_purok TEXT NOT NULL,
    barangay TEXT NOT NULL DEFAULT 'Barangay San Isidro',
    cityMunicipal TEXT NOT NULL DEFAULT 'Calauan',
    Province TEXT NOT NULL DEFAULT 'Laguna',
    residentCode TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Current' CHECK (status IN ('Current', 'Previous')),
    recordedAt TEXT NOT NULL DEFAULT (date('now')),
    FOREIGN KEY (residentCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS educationHistory (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    level TEXT NOT NULL,
    schoolName TEXT NOT NULL,
    schoolAddress TEXT NOT NULL DEFAULT '',
    yearGraduated TEXT NOT NULL DEFAULT '',
    residentCode TEXT NOT NULL,
    FOREIGN KEY (residentCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    jobDescription TEXT NOT NULL,
    residentCode TEXT NOT NULL,
    companyAgency TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Current' CHECK (status IN ('Current', 'Previous')),
    startedAt TEXT NOT NULL DEFAULT (date('now')),
    FOREIGN KEY (residentCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS staffOfficial (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    resCode TEXT NOT NULL,
    position TEXT NOT NULL,
    committee TEXT NOT NULL DEFAULT '',
    code TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
    FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    docCode TEXT NOT NULL UNIQUE,
    document TEXT NOT NULL,
    templateFile TEXT NULL,
    templateOriginalName TEXT NULL,
    amount REAL NOT NULL DEFAULT 0,
    description TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    docCode TEXT NOT NULL,
    resCode TEXT NOT NULL,
    purposeType TEXT NOT NULL DEFAULT 'General',
    purpose TEXT NOT NULL DEFAULT '',
    requestStatus TEXT NOT NULL DEFAULT 'Pending Payment',
    attendingClerk INTEGER NULL,
    attendingClerkLabel TEXT NOT NULL DEFAULT '',
    isBypass INTEGER NOT NULL DEFAULT 0,
    bypassReason TEXT NOT NULL DEFAULT '',
    onDutyOfficial TEXT NULL,
    cedulaNo TEXT NULL,
    cedulaBypassed INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'Active',
    reqCode TEXT NOT NULL UNIQUE,
    validity TEXT NOT NULL,
    createdAt TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (docCode) REFERENCES documents(docCode) ON UPDATE CASCADE,
    FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (attendingClerk) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (onDutyOfficial) REFERENCES staffOfficial(code) ON DELETE SET NULL ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reqCode TEXT NOT NULL UNIQUE,
    orNo TEXT NOT NULL UNIQUE,
    cedNo TEXT NOT NULL DEFAULT '',
    amount REAL NOT NULL,
    recieveBy TEXT NOT NULL,
    paidAt TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (reqCode) REFERENCES requests(reqCode) ON DELETE CASCADE ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS cedulas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cedNo TEXT NOT NULL UNIQUE,
    resCode TEXT NOT NULL,
    amount REAL NOT NULL,
    validity TEXT NOT NULL,
    dateAcquired TEXT NOT NULL,
    issuedBy TEXT NOT NULL DEFAULT 'Office of the Treasurer',
    FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS complaints (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    compCode TEXT NOT NULL UNIQUE,
    complainant TEXT NOT NULL,
    respondent TEXT NOT NULL,
    description TEXT NOT NULL,
    issue TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Filed',
    verdict TEXT NOT NULL DEFAULT '',
    verdictDate TEXT NULL,
    createdAt TEXT NOT NULL DEFAULT (date('now'))
  );

  CREATE TABLE IF NOT EXISTS complaintStatus (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    compCode TEXT NOT NULL,
    actions TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,
    loggedBy TEXT NOT NULL DEFAULT 'Lupon Secretary',
    loggedAt TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (compCode) REFERENCES complaints(compCode) ON DELETE CASCADE ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS businessCategory (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    categoryName TEXT NOT NULL,
    categoryCode TEXT NOT NULL UNIQUE
  );

  CREATE TABLE IF NOT EXISTS businessRequirements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    categoryCode TEXT NOT NULL,
    requirements TEXT NOT NULL,
    FOREIGN KEY (categoryCode) REFERENCES businessCategory(categoryCode) ON DELETE CASCADE ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS businesses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    resCode TEXT NOT NULL,
    businessName TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL,
    category TEXT NOT NULL,
    productService TEXT NOT NULL DEFAULT '',
    businessCode TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'Active',
    \`long\` REAL NULL,
    latt REAL NULL,
    checkedRequirements TEXT NOT NULL DEFAULT '[]',
    FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (category) REFERENCES businessCategory(categoryCode) ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS activeBusiness (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    businessCode TEXT NOT NULL UNIQUE,
    permitNo TEXT NOT NULL,
    issuedAt TEXT NOT NULL,
    validity TEXT NOT NULL,
    closureIssuedAt TEXT NULL,
    closureReason TEXT NULL,
    FOREIGN KEY (businessCode) REFERENCES businesses(businessCode) ON DELETE CASCADE ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS residentIds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cardCode TEXT NOT NULL UNIQUE,
    resCode TEXT NOT NULL,
    issuedAt TEXT NOT NULL,
    expiryDate TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Revoked')),
    emergencyContact TEXT NOT NULL DEFAULT '',
    emergencyPhone TEXT NOT NULL DEFAULT '',
    renewalCount INTEGER NOT NULL DEFAULT 0,
    issuedBy TEXT NOT NULL DEFAULT 'Barangay Secretariat',
    FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS basicMedRecs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    resCode TEXT NOT NULL UNIQUE,
    allergies TEXT NOT NULL DEFAULT 'None reported',
    chronicCondition TEXT NOT NULL DEFAULT 'None reported',
    famMedHistory TEXT NOT NULL DEFAULT 'None reported',
    currentMedication TEXT NOT NULL DEFAULT 'None',
    updatedAt TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS maintenance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    resCode TEXT NOT NULL,
    medicine TEXT NOT NULL,
    medicationFor TEXT NOT NULL,
    dosage TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Active',
    FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS vaccinationHistory (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    resCode TEXT NOT NULL,
    dateVaccinated TEXT NOT NULL,
    vaccine TEXT NOT NULL,
    dose TEXT NOT NULL DEFAULT '1st Dose',
    administeredBy TEXT NOT NULL DEFAULT 'Barangay Health Center',
    FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS hospitalizationHistory (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    resCode TEXT NOT NULL,
    dateAdmit TEXT NOT NULL,
    dateRelease TEXT NOT NULL DEFAULT '',
    hospitalName TEXT NOT NULL,
    diagnosis TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (resCode) REFERENCES residents(code) ON DELETE CASCADE ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS complaintSummons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    summonCode TEXT NOT NULL UNIQUE,
    compCode TEXT NOT NULL,
    summonNo TEXT NOT NULL DEFAULT '1st Summon',
    hearingDate TEXT NOT NULL,
    hearingTime TEXT NOT NULL DEFAULT '09:00',
    venue TEXT NOT NULL DEFAULT 'Barangay Hall, Lupon Session Room',
    presidingOfficial TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    issuedBy TEXT NOT NULL DEFAULT 'Lupon Secretary',
    issuedAt TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (compCode) REFERENCES complaints(compCode) ON DELETE CASCADE ON UPDATE CASCADE
  );

  CREATE TABLE IF NOT EXISTS systemSettings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    barangayName TEXT NOT NULL DEFAULT 'Barangay San Isidro',
    systemTitle TEXT NOT NULL DEFAULT 'Barangay Management Information System',
    municipality TEXT NOT NULL DEFAULT 'Calauan',
    province TEXT NOT NULL DEFAULT 'Laguna',
    region TEXT NOT NULL DEFAULT 'Region IV-A (CALABARZON)',
    address TEXT NOT NULL DEFAULT 'Purok 1, National Highway, Barangay San Isidro, Calauan, Laguna',
    zipCode TEXT NOT NULL DEFAULT '4012',
    contactNo TEXT NOT NULL DEFAULT '(049) 568-0142',
    email TEXT NOT NULL DEFAULT 'brgy.sanisidro.calauan@gov.ph',
    officeHours TEXT NOT NULL DEFAULT 'Monday - Friday, 8:00 AM - 5:00 PM',
    punongBarangay TEXT NOT NULL DEFAULT 'Hon. Roberto M. Dela Cruz',
    tagline TEXT NOT NULL DEFAULT 'Dedicated to unity, transparent local governance, and responsive public service for every household.',
    logoFile TEXT NULL,
    updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_residents_hh ON residents(houseHoldCode);
  CREATE INDEX IF NOT EXISTS idx_addresses_res ON addresses(residentCode);
  CREATE INDEX IF NOT EXISTS idx_jobs_res ON jobs(residentCode);
  CREATE INDEX IF NOT EXISTS idx_requests_res ON requests(resCode);
  CREATE INDEX IF NOT EXISTS idx_cedulas_res ON cedulas(resCode);
  CREATE INDEX IF NOT EXISTS idx_complaint_status_code ON complaintStatus(compCode);
  CREATE INDEX IF NOT EXISTS idx_complaint_summons_code ON complaintSummons(compCode);
  CREATE INDEX IF NOT EXISTS idx_businesses_cat ON businesses(category);
`;

export async function initDatabase(): Promise<void> {
  if (initialized) return;

  if (DB_CLIENT === 'mysql') {
    const cfg = getMysqlConfig();
    const bootstrapConn = await mysql.createConnection({
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      password: cfg.password,
      charset: 'utf8mb4',
    });
    try {
      await bootstrapConn.query(
        `CREATE DATABASE IF NOT EXISTS \`${cfg.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
      );
    } finally {
      await bootstrapConn.end();
    }

    mysqlPool = mysql.createPool({
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      password: cfg.password,
      database: cfg.database,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      charset: 'utf8mb4',
      dateStrings: true,
    });

    for (const stmt of MYSQL_DDL_STATEMENTS) {
      await mysqlPool.query(stmt);
    }
    console.log(`[BMIS DB] Connected to MySQL (${cfg.host}:${cfg.port}/${cfg.database})`);
  } else {
    const s = getSqlite();
    s.exec(SQLITE_DDL);
    const sessionCols = s.prepare(`PRAGMA table_info(sessions)`).all() as Array<{ name: string }>;
    if (!sessionCols.some((c) => c.name === 'targetSystem')) {
      s.exec(`ALTER TABLE sessions ADD COLUMN targetSystem TEXT NOT NULL DEFAULT 'admin'`);
    }
    console.log(`[BMIS DB] Using embedded SQLite (${DB_PATH})`);
  }

  await ensureSystemSettingsRow(db);

  const countRow = await db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM household');
  if (!countRow || Number(countRow.cnt) === 0) {
    await seedInitialRecords();
  } else {
    const ensureOfficials = [
      ['RES-0003', 'SK Chairman', 'Youth & Sports Development', 'OFF-005'],
      ['RES-0002', 'Barangay Secretary', 'Records, Ordinances & Council Minutes', 'OFF-006'],
      ['RES-0007', 'Barangay Treasurer', 'Treasury, Collections & Disbursements', 'OFF-007'],
    ] as const;
    for (const [resCode, position, committee, code] of ensureOfficials) {
      const hasPos = await db.get('SELECT id FROM staffOfficial WHERE position = ? LIMIT 1', position);
      const hasRes = await db.get('SELECT code FROM residents WHERE code = ? LIMIT 1', resCode);
      const hasCode = await db.get('SELECT id FROM staffOfficial WHERE code = ? LIMIT 1', code);
      if (!hasPos && hasRes && !hasCode) {
        await db.run(
          'INSERT INTO staffOfficial (resCode, position, committee, code, status) VALUES (?, ?, ?, ?, ?)',
          resCode,
          position,
          committee,
          code,
          'Active'
        );
      }
    }
  }

  initialized = true;
}

async function seedInitialRecords(): Promise<void> {
  await db.transaction(async (tx) => {
    const households = [
      ['HH-0001', 'Active', '14 Mabini St., Purok 1, Brgy. San Isidro', 121.3132, 14.1502, 'Dela Cruz'],
      ['HH-0002', 'Active', '28 Rizal Ave., Purok 2, Brgy. San Isidro', 121.3158, 14.1511, 'Santos'],
      ['HH-0003', 'Active', '09 Sampaguita Lane, Purok 3, Brgy. San Isidro', 121.3171, 14.1483, 'Reyes'],
      ['HH-0004', 'Active', '42 Narra Rd., Purok 4, Brgy. San Isidro', 121.3121, 14.1476, 'Mendoza'],
      ['HH-0005', 'Active', '05 Acacia St., Purok 5, Brgy. San Isidro', 121.3144, 14.1462, 'Bautista'],
      ['HH-0006', 'Active', '19 Mahogany Blvd., Purok 6, Brgy. San Isidro', 121.3164, 14.1498, 'Villanueva'],
    ];
    for (const hh of households) {
      await tx.run(
        'INSERT INTO household (code, status, address, `long`, latt, lastName) VALUES (?, ?, ?, ?, ?, ?)',
        ...hh
      );
    }

    const residents = [
      ['Roberto', 'Magsaysay', 'Dela Cruz', 'Male', '1972-04-18', 'Calauan, Laguna', 'O+', 'Married', 'Filipino', 'Roman Catholic', '170 cm', '72 kg', 'Ernesto Dela Cruz', 'Lourdes Magsaysay', 'College Graduate', 'RES-0001', 'HH-0001', 'Active', 0, 0, 'Resident'],
      ['Elena', 'Castro', 'Dela Cruz', 'Female', '1975-08-24', 'San Pablo City, Laguna', 'A+', 'Married', 'Filipino', 'Roman Catholic', '158 cm', '56 kg', 'Arturo Castro', 'Teresita Ramos', 'College Graduate', 'RES-0002', 'HH-0001', 'Active', 0, 0, 'Resident'],
      ['Marco', 'Castro', 'Dela Cruz', 'Male', '2002-11-09', 'Calauan, Laguna', 'O+', 'Single', 'Filipino', 'Roman Catholic', '173 cm', '65 kg', 'Roberto Dela Cruz', 'Elena Castro', 'College Graduate', 'RES-0003', 'HH-0001', 'Active', 0, 0, 'Resident'],
      ['Leticia', 'Soriano', 'Santos', 'Female', '1968-02-12', 'Los Banos, Laguna', 'B+', 'Married', 'Filipino', 'Roman Catholic', '156 cm', '61 kg', 'Vicente Soriano', 'Amparo Dizon', 'College Graduate', 'RES-0004', 'HH-0002', 'Active', 0, 0, 'Resident'],
      ['Danilo', 'Mercado', 'Santos', 'Male', '1966-09-03', 'Calauan, Laguna', 'B+', 'Married', 'Filipino', 'Roman Catholic', '168 cm', '74 kg', 'Pedro Santos', 'Rosa Mercado', 'Vocational', 'RES-0005', 'HH-0002', 'Active', 1, 0, 'Resident'],
      ['Fernando', 'Aquino', 'Reyes', 'Male', '1980-06-30', 'Santa Cruz, Laguna', 'AB+', 'Married', 'Filipino', 'Iglesia ni Cristo', '171 cm', '70 kg', 'Ramon Reyes', 'Corazon Aquino', 'College Graduate', 'RES-0006', 'HH-0003', 'Active', 0, 0, 'Resident'],
      ['Clarissa', 'Diaz', 'Mendoza', 'Female', '1985-03-15', 'Calauan, Laguna', 'O-', 'Single', 'Filipino', 'Born Again Christian', '160 cm', '54 kg', 'Jaime Mendoza', 'Norma Diaz', 'High School Graduate', 'RES-0007', 'HH-0004', 'Active', 0, 1, 'Resident'],
      ['Miguel', 'Ocampo', 'Bautista', 'Male', '1991-07-21', 'Bay, Laguna', 'A+', 'Married', 'Filipino', 'Roman Catholic', '169 cm', '68 kg', 'Alfredo Bautista', 'Josefina Ocampo', 'Vocational', 'RES-0008', 'HH-0005', 'Active', 0, 0, 'Resident'],
      ['Patricia', 'Flores', 'Villanueva', 'Female', '1979-12-02', 'Victoria, Laguna', 'O+', 'Married', 'Filipino', 'Roman Catholic', '162 cm', '58 kg', 'Nestor Flores', 'Erlinda Cruz', 'College Graduate', 'RES-0009', 'HH-0006', 'Active', 0, 0, 'Resident'],
      ['Jerome', 'Pascual', 'Navarro', 'Male', '1998-05-14', 'Calauan, Laguna', 'A-', 'Single', 'Filipino', 'Roman Catholic', '174 cm', '67 kg', 'Rogelio Navarro', 'Marites Pascual', 'Senior High Graduate', 'RES-0010', null, 'Active', 0, 0, 'Resident'],
      ['Hector', 'Lim', 'Tan', 'Male', '1983-10-08', 'San Pablo City, Laguna', 'B-', 'Married', 'Filipino', 'Roman Catholic', '172 cm', '76 kg', 'Manuel Tan', 'Grace Lim', 'College Graduate', 'RES-0011', null, 'Active', 0, 0, 'Non-Resident'],
      ['Sonia', 'Velasco', 'Gutierrez', 'Female', '1988-01-27', 'Los Banos, Laguna', 'O+', 'Single', 'Filipino', 'Roman Catholic', '159 cm', '55 kg', 'Oscar Gutierrez', 'Lilia Velasco', 'College Graduate', 'RES-0012', null, 'Active', 0, 0, 'Non-Resident'],
    ];
    for (const r of residents) {
      await tx.run(
        `INSERT INTO residents (
          firstName, middleName, lastName, sex, bday, birthPlace, bloodType, civilStatus,
          citizenship, religion, height, weight, fatherName, motherMaidenName,
          educationalAttainment, code, houseHoldCode, status, isPWD, isIPMember, resType
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ...r
      );
    }

    const addrSeeds = [
      ['14', 'Mabini St., Purok 1', 'Barangay San Isidro', 'Calauan', 'Laguna', 'RES-0001', 'Current', '2021-06-10'],
      ['03', 'Bonifacio St., Purok 4', 'Barangay San Isidro', 'Calauan', 'Laguna', 'RES-0001', 'Previous', '2014-03-01'],
      ['14', 'Mabini St., Purok 1', 'Barangay San Isidro', 'Calauan', 'Laguna', 'RES-0002', 'Current', '2021-06-10'],
      ['14', 'Mabini St., Purok 1', 'Barangay San Isidro', 'Calauan', 'Laguna', 'RES-0003', 'Current', '2021-06-10'],
      ['28', 'Rizal Ave., Purok 2', 'Barangay San Isidro', 'Calauan', 'Laguna', 'RES-0004', 'Current', '2018-09-14'],
      ['28', 'Rizal Ave., Purok 2', 'Barangay San Isidro', 'Calauan', 'Laguna', 'RES-0005', 'Current', '2018-09-14'],
      ['09', 'Sampaguita Lane, Purok 3', 'Barangay San Isidro', 'Calauan', 'Laguna', 'RES-0006', 'Current', '2022-01-19'],
      ['11', 'Ilang-Ilang St., Purok 2', 'Barangay San Isidro', 'Calauan', 'Laguna', 'RES-0006', 'Previous', '2016-05-11'],
      ['42', 'Narra Rd., Purok 4', 'Barangay San Isidro', 'Calauan', 'Laguna', 'RES-0007', 'Current', '2019-11-04'],
      ['05', 'Acacia St., Purok 5', 'Barangay San Isidro', 'Calauan', 'Laguna', 'RES-0008', 'Current', '2020-04-22'],
      ['19', 'Mahogany Blvd., Purok 6', 'Barangay San Isidro', 'Calauan', 'Laguna', 'RES-0009', 'Current', '2017-08-08'],
      ['Unit B', 'National Hwy., Purok 1', 'Barangay San Isidro', 'Calauan', 'Laguna', 'RES-0010', 'Current', '2024-02-12'],
      ['88', 'Schetelig Ave.', 'Barangay IV-A', 'San Pablo City', 'Laguna', 'RES-0011', 'Current', '2023-01-05'],
      ['104', 'Lopez Ave.', 'Barangay Batong Malake', 'Los Banos', 'Laguna', 'RES-0012', 'Current', '2023-07-18'],
    ];
    for (const a of addrSeeds) {
      await tx.run(
        'INSERT INTO addresses (bldg_no, street_purok, barangay, cityMunicipal, Province, residentCode, status, recordedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        ...a
      );
    }

    const jobs = [
      ['Punong Barangay', 'RES-0001', 'LGU Barangay San Isidro', 'Current', '2023-11-01'],
      ['Operations Supervisor', 'RES-0001', 'Laguna Agri-Processing Corp.', 'Previous', '2012-03-15'],
      ['Public School Teacher', 'RES-0002', 'San Isidro Elementary School (DepEd)', 'Current', '2001-06-04'],
      ['Junior Software Intern', 'RES-0003', 'Southern Tech Solutions', 'Previous', '2024-01-15'],
      ['Barangay Kagawad', 'RES-0004', 'LGU Barangay San Isidro', 'Current', '2023-11-01'],
      ['Master Electrician', 'RES-0005', 'Self-Employed Contractor', 'Current', '2015-04-10'],
      ['Barangay Kagawad', 'RES-0006', 'LGU Barangay San Isidro', 'Current', '2023-11-01'],
      ['Store Proprietor', 'RES-0007', 'Clarissa Sari-Sari Store', 'Current', '2020-02-01'],
      ['Motorcycle Mechanic', 'RES-0008', 'Bautista Motor Works', 'Current', '2019-06-12'],
      ['Auto Helper', 'RES-0008', 'Calauan Highway Garage', 'Previous', '2014-01-20'],
      ['Barangay Kagawad', 'RES-0009', 'LGU Barangay San Isidro', 'Current', '2023-11-01'],
      ['Registered Pharmacist', 'RES-0012', 'San Isidro Community Pharmacy', 'Current', '2023-08-01'],
    ];
    for (const j of jobs) {
      await tx.run(
        'INSERT INTO jobs (jobDescription, residentCode, companyAgency, status, startedAt) VALUES (?, ?, ?, ?, ?)',
        ...j
      );
    }

    const edus = [
      ['College', 'Laguna State Polytechnic University', 'Santa Cruz, Laguna', '1994', 'RES-0001'],
      ['Secondary', 'Dayap National High School', 'Calauan, Laguna', '1990', 'RES-0001'],
      ['College', 'Philippine Normal University', 'Manila', '1997', 'RES-0002'],
      ['College', 'Laguna State Polytechnic University', 'Los Banos, Laguna', '2024', 'RES-0003'],
      ['College', 'San Pablo Colleges', 'San Pablo City, Laguna', '1990', 'RES-0004'],
      ['Vocational', 'TESDA Laguna Training Center', 'Calamba, Laguna', '2013', 'RES-0008'],
    ];
    for (const e of edus) {
      await tx.run(
        'INSERT INTO educationHistory (level, schoolName, schoolAddress, yearGraduated, residentCode) VALUES (?, ?, ?, ?, ?)',
        ...e
      );
    }

    const officials = [
      ['RES-0001', 'Punong Barangay', 'Executive & Governance', 'OFF-001', 'Active'],
      ['RES-0004', 'Barangay Kagawad', 'Health, Sanitation & Social Services', 'OFF-002', 'Active'],
      ['RES-0006', 'Barangay Kagawad', 'Peace, Order & Public Safety', 'OFF-003', 'Active'],
      ['RES-0009', 'Barangay Kagawad', 'Finance, Budget & Appropriations', 'OFF-004', 'Active'],
      ['RES-0003', 'SK Chairman', 'Youth & Sports Development', 'OFF-005', 'Active'],
      ['RES-0002', 'Barangay Secretary', 'Records, Ordinances & Council Minutes', 'OFF-006', 'Active'],
      ['RES-0007', 'Barangay Treasurer', 'Treasury, Collections & Disbursements', 'OFF-007', 'Active'],
    ];
    for (const o of officials) {
      await tx.run(
        'INSERT INTO staffOfficial (resCode, position, committee, code, status) VALUES (?, ?, ?, ?, ?)',
        ...o
      );
    }

    const docs = [
      ['DOC-001', 'Attestation', null, null, 50.0, 'Sworn barangay attestation certifying residency facts, income status, or personal statements.'],
      ['DOC-002', 'Barangay Clearance', null, null, 75.0, 'Standard barangay clearance for employment, postal ID, police clearance, or bank applications.'],
      ['DOC-003', 'Barangay Indigent Regular', null, null, 0.0, 'Certification of indigency for scholarships, educational assistance, and government aid (Free).'],
      ['DOC-004', 'Barangay Indigent With Patient', null, null, 0.0, 'Medical indigency certification naming the patient for hospital billing and PCSO/DSWD support (Free).'],
      ['DOC-005', 'Barangay Certificate Regular', null, null, 50.0, 'Official barangay certification of residency, good moral character, or late registration.'],
      ['DOC-006', 'Barangay Certificate - First Time Job Seeker', null, null, 0.0, 'Fee-exempt certification under Republic Act No. 11261 for first-time employment applicants (Free).'],
      ['DOC-007', 'Barangay Business Clearance', null, null, 250.0, 'Annual clearance authorizing operation of commercial establishments inside barangay jurisdiction.'],
    ];
    for (const d of docs) {
      await tx.run(
        'INSERT INTO documents (docCode, document, templateFile, templateOriginalName, amount, description) VALUES (?, ?, ?, ?, ?, ?)',
        ...d
      );
    }

    const yearEnd = `${new Date().getUTCFullYear()}-12-31`;
    const cedulas = [
      ['CTC-2026-00142', 'RES-0001', 120.0, yearEnd, isoDateOffset(-90), 'Office of the Treasurer'],
      ['CTC-2026-00198', 'RES-0002', 95.0, yearEnd, isoDateOffset(-65), 'Office of the Treasurer'],
      ['CTC-2026-00241', 'RES-0007', 65.0, yearEnd, isoDateOffset(-30), 'Office of the Treasurer'],
      ['CTC-2026-00289', 'RES-0008', 80.0, yearEnd, isoDateOffset(-14), 'Office of the Treasurer'],
      ['CTC-2025-00877', 'RES-0010', 50.0, isoDateOffset(-120), isoDateOffset(-400), 'Office of the Treasurer'],
    ];
    for (const c of cedulas) {
      await tx.run(
        'INSERT INTO cedulas (cedNo, resCode, amount, validity, dateAcquired, issuedBy) VALUES (?, ?, ?, ?, ?, ?)',
        ...c
      );
    }

    const reqInsertSql = `
      INSERT INTO requests (
        docCode, resCode, purposeType, purpose, requestStatus, attendingClerk, attendingClerkLabel,
        isBypass, bypassReason, onDutyOfficial, cedulaNo, cedulaBypassed, status, reqCode, validity, createdAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    await tx.run(reqInsertSql, 'DOC-002', 'RES-0007', 'Employment', 'Local bank account opening', 'Paid', null, 'Barangay Clerk', 0, '', 'OFF-001', 'CTC-2026-00241', 0, 'Active', 'REQ-2026-0001', isoDateOffset(180), `${isoDateOffset(-5)} 09:15:00`);
    await tx.run(reqInsertSql, 'DOC-005', 'RES-0008', 'Legal / ID', 'Driver license renewal requirement', 'Pending Payment', null, 'Barangay Clerk', 0, '', 'OFF-001', 'CTC-2026-00289', 0, 'Active', 'REQ-2026-0002', isoDateOffset(180), `${isoDateOffset(-1)} 14:20:00`);
    await tx.run(reqInsertSql, 'DOC-006', 'RES-0003', 'First Time Job Seeker', 'RA 11261 employment application', 'Free', null, 'Barangay Clerk', 0, '', 'OFF-001', null, 1, 'Active', 'REQ-2026-0003', isoDateOffset(365), `${isoDateOffset(-3)} 10:40:00`);
    await tx.run(reqInsertSql, 'DOC-002', 'RES-0005', 'Medical / Assistance', 'PWD livelihood grant clearance', 'Bypassed (Free)', null, 'Barangay Clerk', 1, 'Fee waived for senior/PWD resident upon councilor approval', 'OFF-002', null, 1, 'Active', 'REQ-2026-0004', isoDateOffset(180), `${isoDateOffset(-2)} 11:05:00`);
    await tx.run(reqInsertSql, 'DOC-007', 'RES-0011', 'Business', 'Annual hardware store clearance', 'Paid', null, 'Barangay Clerk', 0, '', 'OFF-004', 'EXT-CTC-99412', 0, 'Active', 'REQ-2026-0005', isoDateOffset(365), `${isoDateOffset(-7)} 15:50:00`);

    await tx.run(
      'INSERT INTO payments (reqCode, orNo, cedNo, amount, recieveBy, paidAt) VALUES (?, ?, ?, ?, ?, ?)',
      'REQ-2026-0001', 'OR-2026-1001', 'CTC-2026-00241', 75.0, 'Municipal/Brgy. Treasurer', `${isoDateOffset(-5)} 09:32:00`
    );
    await tx.run(
      'INSERT INTO payments (reqCode, orNo, cedNo, amount, recieveBy, paidAt) VALUES (?, ?, ?, ?, ?, ?)',
      'REQ-2026-0005', 'OR-2026-1002', 'EXT-CTC-99412', 250.0, 'Municipal/Brgy. Treasurer', `${isoDateOffset(-7)} 16:05:00`
    );

    const compSql = `
      INSERT INTO complaints (compCode, complainant, respondent, description, issue, status, verdict, verdictDate, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    await tx.run(
      compSql,
      'BLT-2026-001',
      'Elena Castro Dela Cruz',
      'Julio Ramirez (Purok 1)',
      'Repeated karaoke and loud exhaust revving past 11:00 PM near residential block affecting elderly neighbors and students.',
      'Noise Complaint',
      'Discussed',
      '',
      null,
      isoDateOffset(-9)
    );
    await tx.run(
      compSql,
      'BLT-2026-002',
      'Clarissa Diaz Mendoza',
      'Armando Cruz (Purok 4)',
      'Dispute regarding placement of concrete drainage pipe encroaching 0.5 meters across shared pathway.',
      'Boundary / Property Dispute',
      'Resolved',
      'Both parties signed an amicable settlement before the Lupon Tagapamayapa. Respondent agreed to relocate the drainage pipe flush against his fence line within 7 working days under Barangay Engineer inspection.',
      isoDateOffset(-4),
      isoDateOffset(-21)
    );
    await tx.run(
      compSql,
      'BLT-2026-003',
      'Miguel Ocampo Bautista',
      'Rico Navarro (Purok 5)',
      'Unsettled balance of PHP 3,200 for motorcycle engine overhaul completed two months prior.',
      'Monetary / Debt Dispute',
      'Summon Served',
      '',
      null,
      isoDateOffset(-5)
    );

    const compLogSql = 'INSERT INTO complaintStatus (compCode, actions, description, status, loggedBy, loggedAt) VALUES (?, ?, ?, ?, ?, ?)';
    await tx.run(compLogSql, 'BLT-2026-001', 'Complaint Filed', 'Recorded formal blotter entry from complainant at barangay desk.', 'Filed', 'Desk Clerk', `${isoDateOffset(-9)} 08:45:00`);
    await tx.run(compLogSql, 'BLT-2026-001', 'Action Taken', 'Tanod patrol conducted evening verification and issued verbal curfew reminder.', 'Action Taken', 'Kagawad F. Reyes', `${isoDateOffset(-7)} 22:30:00`);
    await tx.run(compLogSql, 'BLT-2026-001', 'Summon Served', 'First hearing summon delivered personally to respondent by Barangay Tanod.', 'Summon Served', 'Desk Clerk', `${isoDateOffset(-4)} 10:15:00`);
    await tx.run(compLogSql, 'BLT-2026-001', 'Discussed', 'Initial conciliation hearing held; parties requested 3-day observation period before final verdict.', 'Discussed', 'Lupon Chair', `${isoDateOffset(-1)} 14:00:00`);

    await tx.run(compLogSql, 'BLT-2026-002', 'Complaint Filed', 'Submitted site photos and lot sketch.', 'Filed', 'Desk Clerk', `${isoDateOffset(-21)} 09:20:00`);
    await tx.run(compLogSql, 'BLT-2026-002', 'Summon Served', 'Notice of confrontation issued to both households.', 'Summon Served', 'Desk Clerk', `${isoDateOffset(-16)} 11:00:00`);
    await tx.run(compLogSql, 'BLT-2026-002', 'Resolved', 'Amicable settlement signed and attested by Punong Barangay.', 'Resolved', 'Punong Barangay', `${isoDateOffset(-4)} 15:30:00`);

    await tx.run(compLogSql, 'BLT-2026-003', 'Complaint Filed', 'Attached signed service job order invoice.', 'Filed', 'Desk Clerk', `${isoDateOffset(-5)} 13:10:00`);
    await tx.run(compLogSql, 'BLT-2026-003', 'Summon Served', 'Summon issued for scheduled mediation conference next Tuesday.', 'Summon Served', 'Desk Clerk', `${isoDateOffset(-2)} 09:40:00`);

    await tx.run('INSERT INTO businessCategory (categoryName, categoryCode) VALUES (?, ?)', 'Food & Eatery', 'CAT-FOOD');
    await tx.run('INSERT INTO businessCategory (categoryName, categoryCode) VALUES (?, ?)', 'Retail & Sari-Sari Store', 'CAT-RETAIL');
    await tx.run('INSERT INTO businessCategory (categoryName, categoryCode) VALUES (?, ?)', 'Automotive & Repair Services', 'CAT-AUTO');
    await tx.run('INSERT INTO businessCategory (categoryName, categoryCode) VALUES (?, ?)', 'Hardware & Construction', 'CAT-HARD');
    await tx.run('INSERT INTO businessCategory (categoryName, categoryCode) VALUES (?, ?)', 'Pharmacy & Health', 'CAT-PHARM');

    const reqs = [
      ['CAT-FOOD', 'Sanitary Clearance'],
      ['CAT-FOOD', 'Food Handler Health Certificate'],
      ['CAT-FOOD', 'Fire Safety Inspection Certificate'],
      ['CAT-FOOD', 'DTI Business Name Registration'],
      ['CAT-RETAIL', 'DTI Business Name Registration'],
      ['CAT-RETAIL', 'Valid Community Tax Certificate (Cedula)'],
      ['CAT-RETAIL', 'Fire Extinguisher Compliance'],
      ['CAT-AUTO', 'Environmental & Used-Oil Disposal Clearance'],
      ['CAT-AUTO', 'Fire Safety Inspection Certificate'],
      ['CAT-AUTO', 'DTI Business Name Registration'],
      ['CAT-HARD', 'DTI Business Name Registration'],
      ['CAT-HARD', 'Fire Safety Inspection Certificate'],
      ['CAT-HARD', 'Zoning / Occupancy Clearance'],
      ['CAT-PHARM', 'FDA License to Operate'],
      ['CAT-PHARM', 'Sanitary Clearance'],
      ['CAT-PHARM', 'PRC License of Supervising Pharmacist'],
    ];
    for (const rq of reqs) {
      await tx.run('INSERT INTO businessRequirements (categoryCode, requirements) VALUES (?, ?)', ...rq);
    }

    const bizSql = `
      INSERT INTO businesses (resCode, businessName, description, address, category, productService, businessCode, status, \`long\`, latt, checkedRequirements)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    await tx.run(bizSql, 'RES-0007', 'Clarissa Sari-Sari & Dry Goods', 'Neighborhood convenience store selling groceries and basic supplies.', '42 Narra Rd., Purok 4', 'CAT-RETAIL', 'Groceries, rice, beverages, household essentials', 'BIZ-0001', 'Active', 121.3122, 14.1477, JSON.stringify(['DTI Business Name Registration', 'Valid Community Tax Certificate (Cedula)', 'Fire Extinguisher Compliance']));
    await tx.run(bizSql, 'RES-0008', 'Bautista Motor Works', 'Motorcycle tune-up, vulcanizing, and spare parts shop.', '05 Acacia St., Purok 5', 'CAT-AUTO', 'Motorcycle repair, oil change, parts', 'BIZ-0002', 'Active', 121.3146, 14.1464, JSON.stringify(['Environmental & Used-Oil Disposal Clearance', 'Fire Safety Inspection Certificate', 'DTI Business Name Registration']));
    await tx.run(bizSql, 'RES-0011', 'Tan Builders & Hardware Supply', 'Commercial hardware and lumber outlet operated by a non-resident proprietor.', 'National Hwy., Purok 1', 'CAT-HARD', 'Cement, steel bars, lumber, electrical supplies', 'BIZ-0003', 'Active', 121.3137, 14.1509, JSON.stringify(['DTI Business Name Registration', 'Fire Safety Inspection Certificate', 'Zoning / Occupancy Clearance']));
    await tx.run(bizSql, 'RES-0012', 'San Isidro Community Pharmacy', 'Retail pharmacy dispensing prescription and OTC medicines.', '22 Rizal Ave., Purok 2', 'CAT-PHARM', 'Prescription medicines, vitamins, first-aid supplies', 'BIZ-0004', 'Active', 121.3154, 14.1506, JSON.stringify(['FDA License to Operate', 'Sanitary Clearance', 'PRC License of Supervising Pharmacist']));
    await tx.run(bizSql, 'RES-0002', 'Kusina ni Elena Eatery', 'Home-cooked Filipino carinderia and catering trays.', '14 Mabini St., Purok 1', 'CAT-FOOD', 'Cooked meals, merienda, packed lunches', 'BIZ-0005', 'Active', 121.3130, 14.1499, JSON.stringify(['Sanitary Clearance', 'Food Handler Health Certificate', 'DTI Business Name Registration']));
    await tx.run(bizSql, 'RES-0010', 'Pascual Street Grill & Refreshments', 'Evening barbecue stand and cold beverages kiosk.', 'National Hwy., Purok 3', 'CAT-FOOD', 'Grilled meats, fruit shakes', 'BIZ-0006', 'Active', 121.3174, 14.1489, JSON.stringify(['DTI Business Name Registration']));

    const actBizSql = 'INSERT INTO activeBusiness (businessCode, permitNo, issuedAt, validity, closureIssuedAt, closureReason) VALUES (?, ?, ?, ?, ?, ?)';
    await tx.run(actBizSql, 'BIZ-0001', 'BP-2026-0101', isoDateOffset(-160), isoDateOffset(205), null, null);
    await tx.run(actBizSql, 'BIZ-0002', 'BP-2026-0102', isoDateOffset(-344), isoDateOffset(21), null, null);
    await tx.run(actBizSql, 'BIZ-0003', 'BP-2026-0103', isoDateOffset(-60), isoDateOffset(305), null, null);
    await tx.run(actBizSql, 'BIZ-0004', 'BP-2026-0104', isoDateOffset(-356), isoDateOffset(9), null, null);
    await tx.run(actBizSql, 'BIZ-0005', 'BP-2025-0089', isoDateOffset(-379), isoDateOffset(-14), null, null);
    await tx.run(actBizSql, 'BIZ-0006', 'BP-2025-0064', isoDateOffset(-407), isoDateOffset(-42), null, null);

    const idSql = `
      INSERT INTO residentIds (cardCode, resCode, issuedAt, expiryDate, status, emergencyContact, emergencyPhone, renewalCount, issuedBy)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    await tx.run(idSql, 'BID-2026-0001', 'RES-0001', isoDateOffset(-120), isoDateOffset(245), 'Active', 'Elena Dela Cruz', '0917-555-0102', 1, 'Barangay Secretariat');
    await tx.run(idSql, 'BID-2026-0002', 'RES-0003', isoDateOffset(-45), isoDateOffset(320), 'Active', 'Roberto Dela Cruz', '0917-555-0101', 0, 'Barangay Secretariat');
    await tx.run(idSql, 'BID-2026-0003', 'RES-0007', isoDateOffset(-347), isoDateOffset(18), 'Active', 'Norma Diaz', '0918-555-0144', 0, 'Barangay Secretariat');
    await tx.run(idSql, 'BID-2025-0041', 'RES-0005', isoDateOffset(-395), isoDateOffset(-30), 'Active', 'Leticia Santos', '0919-555-0129', 2, 'Barangay Secretariat');
    await tx.run(idSql, 'BID-2026-0004', 'RES-0008', isoDateOffset(-90), isoDateOffset(275), 'Active', 'Josefina Bautista', '0927-555-0188', 0, 'Barangay Secretariat');

    const now = nowUtcDatetime();
    const medSql = `
      INSERT INTO basicMedRecs (resCode, allergies, chronicCondition, famMedHistory, currentMedication, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?)
    `;
    await tx.run(medSql, 'RES-0001', 'Penicillin (mild rash)', 'Controlled Stage 1 Hypertension', 'Father: Hypertension; Mother: Type 2 Diabetes', 'Losartan 50mg OD', now);
    await tx.run(medSql, 'RES-0005', 'No known drug allergies', 'Type 2 Diabetes Mellitus, Osteoarthritis', 'Mother: Diabetes', 'Metformin 500mg BID, Glimepiride 2mg OD', now);
    await tx.run(medSql, 'RES-0007', 'Shellfish', 'Mild Intermittent Asthma', 'None reported', 'Salbutamol inhaler PRN', now);

    const maintSql = 'INSERT INTO maintenance (resCode, medicine, medicationFor, dosage, status) VALUES (?, ?, ?, ?, ?)';
    await tx.run(maintSql, 'RES-0001', 'Losartan Potassium', 'Hypertension', '50mg once daily (morning)', 'Active');
    await tx.run(maintSql, 'RES-0005', 'Metformin HCl', 'Type 2 Diabetes', '500mg twice daily with meals', 'Active');
    await tx.run(maintSql, 'RES-0005', 'Amlodipine Besylate', 'Blood Pressure Support', '5mg once daily', 'Active');
    await tx.run(maintSql, 'RES-0007', 'Salbutamol Nebule/MDI', 'Asthma relief', '100mcg 2 puffs as needed', 'Active');

    const vaxSql = 'INSERT INTO vaccinationHistory (resCode, dateVaccinated, vaccine, dose, administeredBy) VALUES (?, ?, ?, ?, ?)';
    await tx.run(vaxSql, 'RES-0001', '2024-10-12', 'Quadrivalent Influenza Vaccine', 'Annual Booster', 'Brgy. San Isidro Health Center');
    await tx.run(vaxSql, 'RES-0001', '2023-05-19', 'Pneumococcal (PCV13)', 'Single Dose', 'RHU Calauan');
    await tx.run(vaxSql, 'RES-0005', '2025-02-08', 'Pneumococcal (PPSV23)', 'Senior Booster', 'Brgy. San Isidro Health Center');
    await tx.run(vaxSql, 'RES-0005', '2024-10-15', 'Quadrivalent Influenza Vaccine', 'Annual Booster', 'Brgy. San Isidro Health Center');
    await tx.run(vaxSql, 'RES-0003', '2022-07-11', 'COVID-19 mRNA Booster', '1st Booster', 'LSPU Vaccination Site');

    const hospSql = 'INSERT INTO hospitalizationHistory (resCode, dateAdmit, dateRelease, hospitalName, diagnosis) VALUES (?, ?, ?, ?, ?)';
    await tx.run(hospSql, 'RES-0005', '2023-09-02', '2023-09-06', 'Laguna Provincial Hospital - San Pablo', 'Hyperglycemia monitoring & knee joint effusion');
    await tx.run(hospSql, 'RES-0007', '2022-11-18', '2022-11-20', 'Los Banos Doctors Hospital', 'Acute asthma exacerbation');
  });
}

export async function generateCode(
  prefix: string,
  table: string,
  column: string,
  executor: QueryExecutor = db
): Promise<string> {
  const allowed: Record<string, string> = {
    household: 'code',
    residents: 'code',
    staffOfficial: 'code',
    documents: 'docCode',
    requests: 'reqCode',
    payments: 'orNo',
    cedulas: 'cedNo',
    complaints: 'compCode',
    complaintSummons: 'summonCode',
    businesses: 'businessCode',
    businessCategory: 'categoryCode',
    activeBusiness: 'permitNo',
    residentIds: 'cardCode',
  };
  const validCol = allowed[table];
  if (!validCol || validCol !== column) {
    throw new Error('Invalid code sequence target');
  }
  const row = await executor.get<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM ${table}`);
  let num = Number(row?.cnt || 0) + 1;
  while (true) {
    const candidate = `${prefix}-${String(num).padStart(4, '0')}`;
    const exists = await executor.get(`SELECT 1 AS found FROM ${table} WHERE ${validCol} = ?`, candidate);
    if (!exists) return candidate;
    num += 1;
  }
}
