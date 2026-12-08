<?php
/**
 * CARNETIER - API Synchronisation Multi-Appareils (MySQL + PHP 8.4)
 * 
 * Permet de récupérer (GET) ou de synchroniser (POST) tous les carnets,
 * pages, post-its et préférences d'étagères pour l'utilisateur connecté.
 */

declare(strict_types=1);

require_once __DIR__ . '/../config.php';
init_cors();

$user = get_authenticated_user();
$userId = $user['id'];
$pdo = get_pdo();

// =====================================================================
// GET : Récupérer toutes les données de l'utilisateur pour l'affichage
// =====================================================================
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    // 1. Carnets
    $stmtNb = $pdo->prepare('SELECT * FROM notebooks WHERE user_id = ? ORDER BY order_index ASC, created_at ASC');
    $stmtNb->execute([$userId]);
    $notebooksRows = $stmtNb->fetchAll();

    // 2. Pages
    $stmtPages = $pdo->prepare('SELECT * FROM pages WHERE user_id = ? ORDER BY page_number ASC, created_at ASC');
    $stmtPages->execute([$userId]);
    $pagesRows = $stmtPages->fetchAll();

    // Grouper les pages par carnet
    $pagesByNotebook = [];
    foreach ($pagesRows as $p) {
        $nbId = $p['notebook_id'];
        if (!isset($pagesByNotebook[$nbId])) {
            $pagesByNotebook[$nbId] = [];
        }
        $pagesByNotebook[$nbId][] = [
            'id' => $p['id'],
            'pageNumber' => (int)$p['page_number'],
            'title' => $p['title'],
            'body' => $p['body'],
            'dateLabel' => $p['date_label'],
            'tags' => json_decode($p['tags_json'] ?? '[]', true) ?: [],
            'stickies' => json_decode($p['stickies_json'] ?? '[]', true) ?: [],
            'checklist' => json_decode($p['checklist_json'] ?? '[]', true) ?: [],
            'webSources' => json_decode($p['web_sources_json'] ?? '[]', true) ?: null,
            'canvasStrokes' => json_decode($p['canvas_strokes_json'] ?? '[]', true) ?: [],
            'isFavorite' => (bool)$p['is_favorite'],
        ];
    }

    $notebooks = [];
    foreach ($notebooksRows as $nb) {
        $nbPages = $pagesByNotebook[$nb['id']] ?? [];
        $notebooks[] = [
            'id' => $nb['id'],
            'title' => $nb['title'],
            'category' => $nb['category'],
            'defaultMode' => $nb['default_mode'],
            'bindingColor' => $nb['binding_color'],
            'bindingMaterial' => $nb['binding_material'],
            'coverPhotoDataUrl' => $nb['cover_photo_data_url'],
            'hasBookmark' => (bool)$nb['has_bookmark'],
            'personalityId' => $nb['personality_id'],
            'customInstruction' => $nb['custom_instruction'],
            'spineWidth' => $nb['spine_width'],
            'spineHeight' => $nb['spine_height'],
            'activePageId' => $nbPages[0]['id'] ?? '',
            'pages' => $nbPages,
            'updatedAtLabel' => 'Synchronisé',
        ];
    }

    // 3. Post-its volants
    $stmtSt = $pdo->prepare('SELECT * FROM loose_stickies WHERE user_id = ? ORDER BY created_at ASC');
    $stmtSt->execute([$userId]);
    $stickiesRows = $stmtSt->fetchAll();
    $looseStickies = [];
    foreach ($stickiesRows as $st) {
        $looseStickies[] = [
            'id' => $st['id'],
            'color' => $st['color'],
            'inputMode' => $st['input_mode'],
            'title' => $st['title'],
            'body' => $st['body'],
            'strokes' => json_decode($st['strokes_json'] ?? '[]', true) ?: [],
            'webSources' => json_decode($st['web_sources_json'] ?? '[]', true) ?: null,
        ];
    }

    // 4. Préférences visuelles
    $stmtSet = $pdo->prepare('SELECT * FROM user_settings WHERE user_id = ?');
    $stmtSet->execute([$userId]);
    $settingsRow = $stmtSet->fetch();
    $settings = null;
    if ($settingsRow) {
        $settings = [
            'appBgStyle' => json_decode($settingsRow['app_bg_style_json'] ?? 'null', true),
            'wallStyle' => json_decode($settingsRow['wall_style_json'] ?? 'null', true),
            'shelfWalls' => json_decode($settingsRow['shelf_walls_json'] ?? 'null', true),
            'customShelfWidth' => $settingsRow['custom_shelf_width'] !== null ? (int)$settingsRow['custom_shelf_width'] : null,
        ];
    }

    json_response([
        'success' => true,
        'user' => [
            'id' => $user['id'],
            'email' => $user['email'],
            'display_name' => $user['display_name'],
            'plan' => $user['plan'],
            'ai_quota_used' => (int)$user['ai_quota_used'],
            'ai_quota_limit' => (int)$user['ai_quota_limit'],
        ],
        'notebooks' => $notebooks,
        'looseStickies' => $looseStickies,
        'settings' => $settings,
        'syncedAt' => date('c'),
    ]);
}

// =====================================================================
// POST : Enregistrer les modifications synchronisées depuis le client
// =====================================================================
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $rawInput = file_get_contents('php://input');
    $payload = json_decode($rawInput, true);

    if (!is_array($payload)) {
        json_response(['error' => 'Payload JSON invalide.'], 400);
    }

    $notebooks = $payload['notebooks'] ?? null;
    $looseStickies = $payload['looseStickies'] ?? null;
    $settings = $payload['settings'] ?? null;

    $pdo->beginTransaction();
    try {
        // Sauvegarde des carnets et de leurs pages
        if (is_array($notebooks)) {
            // Remplacer proprement les carnets de cet utilisateur
            $pdo->prepare('DELETE FROM notebooks WHERE user_id = ?')->execute([$userId]);
            $pdo->prepare('DELETE FROM pages WHERE user_id = ?')->execute([$userId]);

            $insNb = $pdo->prepare('INSERT INTO notebooks (id, user_id, title, category, default_mode, binding_color, binding_material, cover_photo_data_url, has_bookmark, personality_id, custom_instruction, spine_width, spine_height, order_index) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            $insPage = $pdo->prepare('INSERT INTO pages (id, notebook_id, user_id, page_number, title, body, date_label, tags_json, stickies_json, checklist_json, web_sources_json, canvas_strokes_json, is_favorite) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');

            foreach ($notebooks as $orderIdx => $nb) {
                $insNb->execute([
                    $nb['id'],
                    $userId,
                    $nb['title'] ?? 'Carnet sans titre',
                    $nb['category'] ?? 'Général',
                    $nb['defaultMode'] ?? 'notes',
                    $nb['bindingColor'] ?? 'terracotta',
                    $nb['bindingMaterial'] ?? 'leather',
                    $nb['coverPhotoDataUrl'] ?? null,
                    !empty($nb['hasBookmark']) ? 1 : 0,
                    $nb['personalityId'] ?? 'classic',
                    $nb['customInstruction'] ?? null,
                    $nb['spineWidth'] ?? 'md',
                    $nb['spineHeight'] ?? 'md',
                    $orderIdx,
                ]);

                $pages = $nb['pages'] ?? [];
                foreach ($pages as $pIdx => $p) {
                    $insPage->execute([
                        $p['id'],
                        $nb['id'],
                        $userId,
                        $p['pageNumber'] ?? ($pIdx + 1),
                        $p['title'] ?? '',
                        $p['body'] ?? '',
                        $p['dateLabel'] ?? '',
                        json_encode($p['tags'] ?? []),
                        json_encode($p['stickies'] ?? []),
                        json_encode($p['checklist'] ?? []),
                        isset($p['webSources']) ? json_encode($p['webSources']) : null,
                        json_encode($p['canvasStrokes'] ?? []),
                        !empty($p['isFavorite']) ? 1 : 0,
                    ]);
                }
            }
        }

        // Sauvegarde des post-its volants
        if (is_array($looseStickies)) {
            $pdo->prepare('DELETE FROM loose_stickies WHERE user_id = ?')->execute([$userId]);
            $insSticky = $pdo->prepare('INSERT INTO loose_stickies (id, user_id, color, input_mode, title, body, strokes_json, web_sources_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($looseStickies as $st) {
                $insSticky->execute([
                    $st['id'],
                    $userId,
                    $st['color'] ?? 'butter',
                    $st['inputMode'] ?? 'text',
                    $st['title'] ?? '',
                    $st['body'] ?? '',
                    json_encode($st['strokes'] ?? []),
                    isset($st['webSources']) ? json_encode($st['webSources']) : null,
                ]);
            }
        }

        // Sauvegarde des préférences visuelles
        if (is_array($settings)) {
            $insSet = $pdo->prepare('REPLACE INTO user_settings (user_id, app_bg_style_json, wall_style_json, shelf_walls_json, custom_shelf_width) VALUES (?, ?, ?, ?, ?)');
            $insSet->execute([
                $userId,
                isset($settings['appBgStyle']) ? json_encode($settings['appBgStyle']) : null,
                isset($settings['wallStyle']) ? json_encode($settings['wallStyle']) : null,
                isset($settings['shelfWalls']) ? json_encode($settings['shelfWalls']) : null,
                $settings['customShelfWidth'] ?? null,
            ]);
        }

        $pdo->commit();
        json_response([
            'success' => true,
            'syncedAt' => date('c'),
            'message' => 'Données synchronisées avec succès sur votre serveur Obambu.',
        ]);
    } catch (Exception $e) {
        $pdo->rollBack();
        json_response(['error' => 'Erreur lors de la synchronisation: ' . $e->getMessage()], 500);
    }
}

json_response(['error' => 'Méthode HTTP non autorisée.'], 405);
