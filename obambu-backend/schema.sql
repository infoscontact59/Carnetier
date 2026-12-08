-- =====================================================================
-- CARNETIER - Schéma de base de données MySQL 8.x / MariaDB
-- Conçu pour hébergement Obambu (cPanel, PHP 8.4, MySQL illimité)
-- Architecture Multi-utilisateurs SaaS (Plans d'abonnement Free / Pro)
-- =====================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- 1. Table des Utilisateurs
CREATE TABLE IF NOT EXISTS `users` (
  `id` VARCHAR(36) NOT NULL,
  `email` VARCHAR(191) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `display_name` VARCHAR(100) NOT NULL DEFAULT 'Abonné Carnetier',
  `plan` ENUM('free', 'pro', 'unlimited') NOT NULL DEFAULT 'free',
  `ai_quota_used` INT NOT NULL DEFAULT 0,
  `ai_quota_limit` INT NOT NULL DEFAULT 40,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `idx_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Table des Carnets
CREATE TABLE IF NOT EXISTS `notebooks` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(36) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `category` VARCHAR(100) NOT NULL DEFAULT 'Général',
  `default_mode` VARCHAR(32) NOT NULL DEFAULT 'notes',
  `binding_color` VARCHAR(32) NOT NULL DEFAULT 'terracotta',
  `binding_material` VARCHAR(32) NOT NULL DEFAULT 'leather',
  `cover_photo_data_url` MEDIUMTEXT NULL,
  `has_bookmark` TINYINT(1) NOT NULL DEFAULT 0,
  `personality_id` VARCHAR(64) NOT NULL DEFAULT 'classic',
  `custom_instruction` TEXT NULL,
  `spine_width` VARCHAR(16) NOT NULL DEFAULT 'md',
  `spine_height` VARCHAR(16) NOT NULL DEFAULT 'md',
  `order_index` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`, `user_id`),
  KEY `idx_notebooks_user` (`user_id`),
  CONSTRAINT `fk_notebooks_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Table des Pages
CREATE TABLE IF NOT EXISTS `pages` (
  `id` VARCHAR(64) NOT NULL,
  `notebook_id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(36) NOT NULL,
  `page_number` INT NOT NULL DEFAULT 1,
  `title` VARCHAR(255) NOT NULL DEFAULT '',
  `body` LONGTEXT NOT NULL,
  `date_label` VARCHAR(64) NOT NULL DEFAULT '',
  `tags_json` TEXT NULL,
  `stickies_json` MEDIUMTEXT NULL,
  `checklist_json` MEDIUMTEXT NULL,
  `web_sources_json` TEXT NULL,
  `canvas_strokes_json` LONGTEXT NULL,
  `is_favorite` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`, `user_id`),
  KEY `idx_pages_notebook` (`notebook_id`, `user_id`),
  CONSTRAINT `fk_pages_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Table des Post-its volants (Espace de travail étagères)
CREATE TABLE IF NOT EXISTS `loose_stickies` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(36) NOT NULL,
  `color` VARCHAR(32) NOT NULL DEFAULT 'butter',
  `input_mode` VARCHAR(16) NOT NULL DEFAULT 'text',
  `title` VARCHAR(255) NOT NULL DEFAULT '',
  `body` TEXT NOT NULL,
  `strokes_json` MEDIUMTEXT NULL,
  `web_sources_json` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`, `user_id`),
  KEY `idx_stickies_user` (`user_id`),
  CONSTRAINT `fk_stickies_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Table des Préférences Visuelles Personnalisées (Papiers peints d'étagères)
CREATE TABLE IF NOT EXISTS `user_settings` (
  `user_id` VARCHAR(36) NOT NULL,
  `app_bg_style_json` TEXT NULL,
  `wall_style_json` TEXT NULL,
  `shelf_walls_json` TEXT NULL,
  `custom_shelf_width` INT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_settings_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
