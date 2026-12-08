<?php
/**
 * CARNETIER - API Authentification Utilisateurs & Gestion de compte (SaaS)
 */

declare(strict_types=1);

require_once __DIR__ . '/../config.php';
init_cors();

$pdo = get_pdo();
$rawInput = file_get_contents('php://input');
$body = json_decode($rawInput, true) ?? [];
$action = $_GET['action'] ?? $body['action'] ?? '';

// 1. Inscription d'un nouvel utilisateur
if ($action === 'register') {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        json_response(['error' => 'Méthode non autorisée'], 405);
    }

    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');
    $displayName = trim((string)($body['display_name'] ?? '')) ?: 'Abonné Carnetier';

    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        json_response(['error' => 'Adresse email invalide.'], 400);
    }
    if (strlen($password) < 6) {
        json_response(['error' => 'Le mot de passe doit comporter au moins 6 caractères.'], 400);
    }

    // Vérifier si l'email existe déjà
    $stmt = $pdo->prepare('SELECT id FROM users WHERE email = ?');
    $stmt->execute([$email]);
    if ($stmt->fetch()) {
        json_response(['error' => 'Cette adresse email est déjà utilisée.'], 409);
    }

    $userId = sprintf(
        '%04x%04x-%04x-%04x-%04x-%04x%04x%04x',
        mt_rand(0, 0xffff), mt_rand(0, 0xffff),
        mt_rand(0, 0xffff),
        mt_rand(0, 0x0fff) | 0x4000,
        mt_rand(0, 0x3fff) | 0x8000,
        mt_rand(0, 0xffff), mt_rand(0, 0xffff), mt_rand(0, 0xffff)
    );

    $passwordHash = password_hash($password, PASSWORD_BCRYPT);
    $plan = 'free'; // Par défaut : plan gratuit
    $aiLimit = 40;  // 40 requêtes gratuites/mois

    $pdo->beginTransaction();
    try {
        $insert = $pdo->prepare('INSERT INTO users (id, email, password_hash, display_name, plan, ai_quota_limit) VALUES (?, ?, ?, ?, ?, ?)');
        $insert->execute([$userId, $email, $passwordHash, $displayName, $plan, $aiLimit]);

        // Créer un carnet de bienvenue personnalisé pour le nouvel utilisateur
        $nbId = 'nb-init-' . substr(md5($userId), 0, 8);
        $insertNb = $pdo->prepare('INSERT INTO notebooks (id, user_id, title, category, default_mode, binding_color, binding_material, personality_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        $insertNb->execute([$nbId, $userId, 'Mon premier carnet', 'Personnel', 'notes', 'terracotta', 'leather', 'classic']);

        $pageId = 'p-init-' . substr(md5($userId), 0, 8);
        $insertPage = $pdo->prepare('INSERT INTO pages (id, notebook_id, user_id, page_number, title, body, date_label) VALUES (?, ?, ?, ?, ?, ?, ?)');
        $welcomeText = "Bienvenue dans Carnetier !\n\nVos notes sont désormais synchronisées en temps réel entre votre PC, votre tablette et votre smartphone.";
        $insertPage->execute([$pageId, $nbId, $userId, 1, 'Bienvenue dans Carnetier', $welcomeText, "Aujourd'hui"]);

        $pdo->commit();
    } catch (Exception $e) {
        $pdo->rollBack();
        json_response(['error' => 'Erreur lors de la création du compte: ' . $e->getMessage()], 500);
    }

    $token = generate_jwt(['uid' => $userId, 'email' => $email]);
    json_response([
        'success' => true,
        'message' => 'Compte créé avec succès.',
        'token' => $token,
        'user' => [
            'id' => $userId,
            'email' => $email,
            'display_name' => $displayName,
            'plan' => $plan,
            'ai_quota_used' => 0,
            'ai_quota_limit' => $aiLimit,
        ],
    ], 201);
}

// 2. Connexion d'un utilisateur existant
if ($action === 'login') {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        json_response(['error' => 'Méthode non autorisée'], 405);
    }

    $email = strtolower(trim((string)($body['email'] ?? '')));
    $password = (string)($body['password'] ?? '');

    if (!$email || !$password) {
        json_response(['error' => 'Email et mot de passe requis.'], 400);
    }

    $stmt = $pdo->prepare('SELECT id, email, password_hash, display_name, plan, ai_quota_used, ai_quota_limit FROM users WHERE email = ?');
    $stmt->execute([$email]);
    $user = $stmt->fetch();

    if (!$user || !password_verify($password, $user['password_hash'])) {
        json_response(['error' => 'Email ou mot de passe incorrect.'], 401);
    }

    $token = generate_jwt(['uid' => $user['id'], 'email' => $user['email']]);
    json_response([
        'success' => true,
        'token' => $token,
        'user' => [
            'id' => $user['id'],
            'email' => $user['email'],
            'display_name' => $user['display_name'],
            'plan' => $user['plan'],
            'ai_quota_used' => (int)$user['ai_quota_used'],
            'ai_quota_limit' => (int)$user['ai_quota_limit'],
        ],
    ]);
}

// 3. Récupérer les informations de l'utilisateur connecté
if ($action === 'me') {
    $user = get_authenticated_user();
    json_response([
        'authenticated' => true,
        'user' => [
            'id' => $user['id'],
            'email' => $user['email'],
            'display_name' => $user['display_name'],
            'plan' => $user['plan'],
            'ai_quota_used' => (int)$user['ai_quota_used'],
            'ai_quota_limit' => (int)$user['ai_quota_limit'],
            'created_at' => $user['created_at'],
        ],
    ]);
}

json_response(['error' => 'Action inconnue. Utilisez register, login ou me.'], 400);
