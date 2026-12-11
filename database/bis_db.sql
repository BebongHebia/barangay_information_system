-- Barangay Management Information System (BMIS) - MySQL Schema
-- Target database: bis_db (MySQL 8.0+ / MariaDB 10.5+)
-- Note: The Node.js server also runs CREATE DATABASE & CREATE TABLE IF NOT EXISTS automatically on startup.

CREATE DATABASE IF NOT EXISTS `bis_db`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `bis_db`;

CREATE TABLE IF NOT EXISTS `users` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `complete_name` VARCHAR(160) NOT NULL,
  `contact` VARCHAR(60) NOT NULL DEFAULT '',
  `role` VARCHAR(40) NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
  `username` VARCHAR(64) NOT NULL,
  `passwordHash` VARCHAR(255) NOT NULL,
  `createdAt` VARCHAR(32) NOT NULL DEFAULT '',
  UNIQUE KEY `uq_users_username` (`username`),
  CONSTRAINT `chk_users_role` CHECK (`role` IN (
    'Admin',
    'Clerk',
    'Survey Personnel',
    'Treasurer',
    'Barangay Responder',
    'Barangay Health Worker'
  )),
  CONSTRAINT `chk_users_status` CHECK (`status` IN ('Active', 'Inactive'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sessions` (
  `tokenHash` VARCHAR(128) PRIMARY KEY,
  `userId` INT NOT NULL,
  `targetSystem` VARCHAR(32) NOT NULL DEFAULT 'admin',
  `expiresAt` VARCHAR(32) NOT NULL,
  `createdAt` VARCHAR(32) NOT NULL DEFAULT '',
  INDEX `idx_sessions_user` (`userId`),
  CONSTRAINT `fk_sessions_user` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `household` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `code` VARCHAR(32) NOT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'Active',
  `address` VARCHAR(255) NOT NULL,
  `long` DOUBLE NOT NULL,
  `latt` DOUBLE NOT NULL,
  `lastName` VARCHAR(100) NOT NULL,
  UNIQUE KEY `uq_household_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `residents` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `firstName` VARCHAR(100) NOT NULL,
  `middleName` VARCHAR(100) NOT NULL DEFAULT '',
  `lastName` VARCHAR(100) NOT NULL,
  `sex` VARCHAR(16) NOT NULL,
  `bday` VARCHAR(20) NOT NULL,
  `birthPlace` VARCHAR(140) NOT NULL DEFAULT '',
  `bloodType` VARCHAR(16) NOT NULL DEFAULT 'Unknown',
  `civilStatus` VARCHAR(40) NOT NULL DEFAULT 'Single',
  `citizenship` VARCHAR(60) NOT NULL DEFAULT 'Filipino',
  `religion` VARCHAR(80) NOT NULL DEFAULT '',
  `height` VARCHAR(32) NOT NULL DEFAULT '',
  `weight` VARCHAR(32) NOT NULL DEFAULT '',
  `fatherName` VARCHAR(140) NOT NULL DEFAULT '',
  `motherMaidenName` VARCHAR(140) NOT NULL DEFAULT '',
  `educationalAttainment` VARCHAR(100) NOT NULL DEFAULT '',
  `code` VARCHAR(32) NOT NULL,
  `houseHoldCode` VARCHAR(32) NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'Active',
  `isPWD` TINYINT(1) NOT NULL DEFAULT 0,
  `isIPMember` TINYINT(1) NOT NULL DEFAULT 0,
  `resType` VARCHAR(24) NOT NULL DEFAULT 'Resident',
  `photoFile` VARCHAR(255) NULL,
  UNIQUE KEY `uq_residents_code` (`code`),
  INDEX `idx_residents_hh` (`houseHoldCode`),
  CONSTRAINT `chk_residents_sex` CHECK (`sex` IN ('Male', 'Female')),
  CONSTRAINT `chk_residents_type` CHECK (`resType` IN ('Resident', 'Non-Resident')),
  CONSTRAINT `fk_residents_hh` FOREIGN KEY (`houseHoldCode`) REFERENCES `household`(`code`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `addresses` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `bldg_no` VARCHAR(60) NOT NULL DEFAULT '',
  `street_purok` VARCHAR(160) NOT NULL,
  `barangay` VARCHAR(100) NOT NULL DEFAULT 'Barangay San Isidro',
  `cityMunicipal` VARCHAR(100) NOT NULL DEFAULT 'Calauan',
  `Province` VARCHAR(100) NOT NULL DEFAULT 'Laguna',
  `residentCode` VARCHAR(32) NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'Current',
  `recordedAt` VARCHAR(32) NOT NULL DEFAULT '',
  INDEX `idx_addresses_res` (`residentCode`),
  CONSTRAINT `chk_addresses_status` CHECK (`status` IN ('Current', 'Previous')),
  CONSTRAINT `fk_addresses_res` FOREIGN KEY (`residentCode`) REFERENCES `residents`(`code`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `educationHistory` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `level` VARCHAR(80) NOT NULL,
  `schoolName` VARCHAR(160) NOT NULL,
  `schoolAddress` VARCHAR(160) NOT NULL DEFAULT '',
  `yearGraduated` VARCHAR(20) NOT NULL DEFAULT '',
  `residentCode` VARCHAR(32) NOT NULL,
  INDEX `idx_edu_res` (`residentCode`),
  CONSTRAINT `fk_edu_res` FOREIGN KEY (`residentCode`) REFERENCES `residents`(`code`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `jobs` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `jobDescription` VARCHAR(160) NOT NULL,
  `residentCode` VARCHAR(32) NOT NULL,
  `companyAgency` VARCHAR(160) NOT NULL DEFAULT '',
  `status` VARCHAR(20) NOT NULL DEFAULT 'Current',
  `startedAt` VARCHAR(32) NOT NULL DEFAULT '',
  INDEX `idx_jobs_res` (`residentCode`),
  CONSTRAINT `chk_jobs_status` CHECK (`status` IN ('Current', 'Previous')),
  CONSTRAINT `fk_jobs_res` FOREIGN KEY (`residentCode`) REFERENCES `residents`(`code`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `staffOfficial` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `resCode` VARCHAR(32) NOT NULL,
  `position` VARCHAR(100) NOT NULL,
  `committee` VARCHAR(160) NOT NULL DEFAULT '',
  `code` VARCHAR(32) NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
  UNIQUE KEY `uq_official_code` (`code`),
  INDEX `idx_official_res` (`resCode`),
  CONSTRAINT `chk_official_status` CHECK (`status` IN ('Active', 'Inactive')),
  CONSTRAINT `fk_official_res` FOREIGN KEY (`resCode`) REFERENCES `residents`(`code`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `documents` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `docCode` VARCHAR(32) NOT NULL,
  `document` VARCHAR(160) NOT NULL,
  `templateFile` VARCHAR(255) NULL,
  `templateOriginalName` VARCHAR(255) NULL,
  `amount` DOUBLE NOT NULL DEFAULT 0,
  `description` VARCHAR(500) NOT NULL DEFAULT '',
  UNIQUE KEY `uq_documents_code` (`docCode`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `requests` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `docCode` VARCHAR(32) NOT NULL,
  `resCode` VARCHAR(32) NOT NULL,
  `purposeType` VARCHAR(100) NOT NULL DEFAULT 'General',
  `purpose` VARCHAR(300) NOT NULL DEFAULT '',
  `requestStatus` VARCHAR(40) NOT NULL DEFAULT 'Pending Payment',
  `attendingClerk` INT NULL,
  `attendingClerkLabel` VARCHAR(160) NOT NULL DEFAULT '',
  `isBypass` TINYINT(1) NOT NULL DEFAULT 0,
  `bypassReason` VARCHAR(300) NOT NULL DEFAULT '',
  `onDutyOfficial` VARCHAR(32) NULL,
  `cedulaNo` VARCHAR(60) NULL,
  `cedulaBypassed` TINYINT(1) NOT NULL DEFAULT 0,
  `status` VARCHAR(32) NOT NULL DEFAULT 'Active',
  `reqCode` VARCHAR(32) NOT NULL,
  `validity` VARCHAR(32) NOT NULL,
  `createdAt` VARCHAR(32) NOT NULL DEFAULT '',
  UNIQUE KEY `uq_requests_code` (`reqCode`),
  INDEX `idx_requests_res` (`resCode`),
  INDEX `idx_requests_doc` (`docCode`),
  CONSTRAINT `fk_requests_doc` FOREIGN KEY (`docCode`) REFERENCES `documents`(`docCode`) ON UPDATE CASCADE,
  CONSTRAINT `fk_requests_res` FOREIGN KEY (`resCode`) REFERENCES `residents`(`code`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_requests_clerk` FOREIGN KEY (`attendingClerk`) REFERENCES `users`(`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_requests_official` FOREIGN KEY (`onDutyOfficial`) REFERENCES `staffOfficial`(`code`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payments` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `reqCode` VARCHAR(32) NOT NULL,
  `orNo` VARCHAR(60) NOT NULL,
  `cedNo` VARCHAR(60) NOT NULL DEFAULT '',
  `amount` DOUBLE NOT NULL,
  `recieveBy` VARCHAR(160) NOT NULL,
  `paidAt` VARCHAR(32) NOT NULL DEFAULT '',
  UNIQUE KEY `uq_payments_req` (`reqCode`),
  UNIQUE KEY `uq_payments_or` (`orNo`),
  CONSTRAINT `fk_payments_req` FOREIGN KEY (`reqCode`) REFERENCES `requests`(`reqCode`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cedulas` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `cedNo` VARCHAR(60) NOT NULL,
  `resCode` VARCHAR(32) NOT NULL,
  `amount` DOUBLE NOT NULL,
  `validity` VARCHAR(32) NOT NULL,
  `dateAcquired` VARCHAR(32) NOT NULL,
  `issuedBy` VARCHAR(160) NOT NULL DEFAULT 'Office of the Treasurer',
  UNIQUE KEY `uq_cedulas_no` (`cedNo`),
  INDEX `idx_cedulas_res` (`resCode`),
  CONSTRAINT `fk_cedulas_res` FOREIGN KEY (`resCode`) REFERENCES `residents`(`code`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `complaints` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `compCode` VARCHAR(32) NOT NULL,
  `complainant` VARCHAR(160) NOT NULL,
  `respondent` VARCHAR(160) NOT NULL,
  `description` TEXT NOT NULL,
  `issue` VARCHAR(160) NOT NULL,
  `status` VARCHAR(40) NOT NULL DEFAULT 'Filed',
  `verdict` TEXT NOT NULL,
  `verdictDate` VARCHAR(32) NULL,
  `createdAt` VARCHAR(32) NOT NULL DEFAULT '',
  UNIQUE KEY `uq_complaints_code` (`compCode`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `complaintStatus` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `compCode` VARCHAR(32) NOT NULL,
  `actions` VARCHAR(160) NOT NULL,
  `description` TEXT NOT NULL,
  `status` VARCHAR(40) NOT NULL,
  `loggedBy` VARCHAR(160) NOT NULL DEFAULT 'Lupon Secretary',
  `loggedAt` VARCHAR(32) NOT NULL DEFAULT '',
  INDEX `idx_complaint_status_code` (`compCode`),
  CONSTRAINT `fk_comp_status_code` FOREIGN KEY (`compCode`) REFERENCES `complaints`(`compCode`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `complaintSummons` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `summonCode` VARCHAR(32) NOT NULL,
  `compCode` VARCHAR(32) NOT NULL,
  `summonNo` VARCHAR(80) NOT NULL DEFAULT '1st Summon',
  `hearingDate` VARCHAR(32) NOT NULL,
  `hearingTime` VARCHAR(40) NOT NULL DEFAULT '09:00',
  `venue` VARCHAR(240) NOT NULL DEFAULT 'Barangay Hall, Lupon Session Room',
  `presidingOfficial` VARCHAR(160) NOT NULL DEFAULT '',
  `notes` TEXT NOT NULL,
  `issuedBy` VARCHAR(160) NOT NULL DEFAULT 'Lupon Secretary',
  `issuedAt` VARCHAR(32) NOT NULL DEFAULT '',
  UNIQUE KEY `uq_summon_code` (`summonCode`),
  INDEX `idx_complaint_summons_code` (`compCode`),
  CONSTRAINT `fk_comp_summons_code` FOREIGN KEY (`compCode`) REFERENCES `complaints`(`compCode`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `businessCategory` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `categoryName` VARCHAR(120) NOT NULL,
  `categoryCode` VARCHAR(32) NOT NULL,
  UNIQUE KEY `uq_biz_cat_code` (`categoryCode`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `businessRequirements` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `categoryCode` VARCHAR(32) NOT NULL,
  `requirements` VARCHAR(200) NOT NULL,
  INDEX `idx_biz_req_cat` (`categoryCode`),
  CONSTRAINT `fk_biz_req_cat` FOREIGN KEY (`categoryCode`) REFERENCES `businessCategory`(`categoryCode`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `businesses` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `resCode` VARCHAR(32) NOT NULL,
  `businessName` VARCHAR(160) NOT NULL,
  `description` VARCHAR(500) NOT NULL DEFAULT '',
  `address` VARCHAR(255) NOT NULL,
  `category` VARCHAR(32) NOT NULL,
  `productService` VARCHAR(300) NOT NULL DEFAULT '',
  `businessCode` VARCHAR(32) NOT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'Active',
  `long` DOUBLE NULL,
  `latt` DOUBLE NULL,
  `checkedRequirements` TEXT NOT NULL,
  UNIQUE KEY `uq_businesses_code` (`businessCode`),
  INDEX `idx_businesses_cat` (`category`),
  INDEX `idx_businesses_res` (`resCode`),
  CONSTRAINT `fk_businesses_res` FOREIGN KEY (`resCode`) REFERENCES `residents`(`code`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_businesses_cat` FOREIGN KEY (`category`) REFERENCES `businessCategory`(`categoryCode`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `activeBusiness` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `businessCode` VARCHAR(32) NOT NULL,
  `permitNo` VARCHAR(60) NOT NULL,
  `issuedAt` VARCHAR(32) NOT NULL,
  `validity` VARCHAR(32) NOT NULL,
  `closureIssuedAt` VARCHAR(32) NULL,
  `closureReason` VARCHAR(500) NULL,
  UNIQUE KEY `uq_active_biz_code` (`businessCode`),
  CONSTRAINT `fk_active_biz` FOREIGN KEY (`businessCode`) REFERENCES `businesses`(`businessCode`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `residentIds` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `cardCode` VARCHAR(40) NOT NULL,
  `resCode` VARCHAR(32) NOT NULL,
  `issuedAt` VARCHAR(32) NOT NULL,
  `expiryDate` VARCHAR(32) NOT NULL,
  `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
  `emergencyContact` VARCHAR(160) NOT NULL DEFAULT '',
  `emergencyPhone` VARCHAR(60) NOT NULL DEFAULT '',
  `renewalCount` INT NOT NULL DEFAULT 0,
  `issuedBy` VARCHAR(160) NOT NULL DEFAULT 'Barangay Secretariat',
  UNIQUE KEY `uq_res_ids_code` (`cardCode`),
  INDEX `idx_res_ids_res` (`resCode`),
  CONSTRAINT `chk_res_ids_status` CHECK (`status` IN ('Active', 'Revoked')),
  CONSTRAINT `fk_res_ids_res` FOREIGN KEY (`resCode`) REFERENCES `residents`(`code`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `basicMedRecs` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `resCode` VARCHAR(32) NOT NULL,
  `allergies` VARCHAR(500) NOT NULL DEFAULT 'None reported',
  `chronicCondition` VARCHAR(500) NOT NULL DEFAULT 'None reported',
  `famMedHistory` VARCHAR(500) NOT NULL DEFAULT 'None reported',
  `currentMedication` VARCHAR(500) NOT NULL DEFAULT 'None',
  `updatedAt` VARCHAR(32) NOT NULL DEFAULT '',
  UNIQUE KEY `uq_basic_med_res` (`resCode`),
  CONSTRAINT `fk_basic_med_res` FOREIGN KEY (`resCode`) REFERENCES `residents`(`code`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `maintenance` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `resCode` VARCHAR(32) NOT NULL,
  `medicine` VARCHAR(160) NOT NULL,
  `medicationFor` VARCHAR(160) NOT NULL,
  `dosage` VARCHAR(160) NOT NULL DEFAULT '',
  `status` VARCHAR(32) NOT NULL DEFAULT 'Active',
  INDEX `idx_maint_res` (`resCode`),
  CONSTRAINT `fk_maint_res` FOREIGN KEY (`resCode`) REFERENCES `residents`(`code`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `vaccinationHistory` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `resCode` VARCHAR(32) NOT NULL,
  `dateVaccinated` VARCHAR(32) NOT NULL,
  `vaccine` VARCHAR(160) NOT NULL,
  `dose` VARCHAR(80) NOT NULL DEFAULT '1st Dose',
  `administeredBy` VARCHAR(160) NOT NULL DEFAULT 'Barangay Health Center',
  INDEX `idx_vax_res` (`resCode`),
  CONSTRAINT `fk_vax_res` FOREIGN KEY (`resCode`) REFERENCES `residents`(`code`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `hospitalizationHistory` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `resCode` VARCHAR(32) NOT NULL,
  `dateAdmit` VARCHAR(32) NOT NULL,
  `dateRelease` VARCHAR(32) NOT NULL DEFAULT '',
  `hospitalName` VARCHAR(200) NOT NULL,
  `diagnosis` VARCHAR(320) NOT NULL DEFAULT '',
  INDEX `idx_hosp_res` (`resCode`),
  CONSTRAINT `fk_hosp_res` FOREIGN KEY (`resCode`) REFERENCES `residents`(`code`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `systemSettings` (
  `id` INT PRIMARY KEY,
  `barangayName` VARCHAR(160) NOT NULL DEFAULT 'Barangay San Isidro',
  `systemTitle` VARCHAR(200) NOT NULL DEFAULT 'Barangay Management Information System',
  `municipality` VARCHAR(120) NOT NULL DEFAULT 'Calauan',
  `province` VARCHAR(120) NOT NULL DEFAULT 'Laguna',
  `region` VARCHAR(140) NOT NULL DEFAULT 'Region IV-A (CALABARZON)',
  `address` VARCHAR(300) NOT NULL DEFAULT 'Purok 1, National Highway, Barangay San Isidro, Calauan, Laguna',
  `zipCode` VARCHAR(24) NOT NULL DEFAULT '4012',
  `contactNo` VARCHAR(100) NOT NULL DEFAULT '(049) 568-0142',
  `email` VARCHAR(160) NOT NULL DEFAULT 'brgy.sanisidro.calauan@gov.ph',
  `officeHours` VARCHAR(160) NOT NULL DEFAULT 'Monday - Friday, 8:00 AM - 5:00 PM',
  `punongBarangay` VARCHAR(160) NOT NULL DEFAULT 'Hon. Roberto M. Dela Cruz',
  `tagline` VARCHAR(400) NOT NULL DEFAULT 'Dedicated to unity, transparent local governance, and responsive public service for every household.',
  `logoFile` VARCHAR(255) NULL,
  `updatedAt` VARCHAR(32) NOT NULL DEFAULT '',
  CONSTRAINT `chk_sys_settings_id` CHECK (`id` = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `systemSettings` (`id`) VALUES (1);
