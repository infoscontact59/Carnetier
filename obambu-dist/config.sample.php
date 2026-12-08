<?php
/**
 * CARNETIER - Configuration Serveur Obambu (PHP 8.4 + MySQL)
 * 
 * Renommez ce fichier en "config.php" sur votre serveur cPanel et 
 * renseignez vos identifiants de base MySQL créés dans Obambu.
 */

declare(strict_types=1);

// Configuration de la Base de Données MySQL Obambu
define('DB_HOST', 'localhost');
define('DB_NAME', 'votre_nom_de_base');      // Ex: cpaneluser_carnetier
define('DB_USER', 'votre_utilisateur_mysql'); // Ex: cpaneluser_carnetier_user
define('DB_PASS', 'votre_mot_de_passe_secret');
define('DB_CHARSET', 'utf8mb4');

// Clé secrète pour signer les jetons de session (JWT HMAC)
define('JWT_SECRET', 'changez_cette_phrase_secrete_aleatoire_tres_longue_123456');

// Clé API Google Gemini (pour les fonctionnalités vocales et IA de Carnetier)
define('GEMINI_API_KEY', 'votre_cle_api_gemini_ici');

// Gestion des autorisations CORS (pour votre domaine et PWA)
function init_cors(): void {
    // Autorise les requêtes de votre sous-domaine ainsi que les tests en local
    $allowed_origins = [
        'https://carnetier.placevendonne.fr',
        'https://placevendonne.fr',
        'http://localhost:3000',
        'http://localhost:5173'
    ];

    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if (in_array($origin, $allowed_origins, true) || empty($origin)) {
        header('Access-Control-Allow-Origin: ' . ($origin ?: '*'));
    } else {
        header('Access-Control-Allow-Origin: https://carnetier.placevendonne.fr');
    }

    header('Access-Control-Allow-Credentials: true');
    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With');

    // Réponse immédiate pour les pré-vols OPTIONS
    if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

// Connexion PDO avec gestion d'erreurs sécurisée
function get_pdo(): PDO {
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }

    $dsn = sprintf('mysql:host=%s;dbname=%s;charset=%s', DB_HOST, DB_NAME, DB_CHARSET);
    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ];

    try {
        $pdo = new PDO($dsn, DB_USER, DB_PASS, $options);
        return $pdo;
    } catch (PDOException $e) {
        error_log('Erreur connexion MySQL Carnetier: ' . $e->getMessage());
        json_response(['error' => 'Impossible de joindre la base de données. Vérifiez config.php.'], 500);
        exit;
    }
}

// Renvoyer une réponse JSON propre
function json_response(mixed $data, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

// Générer un jeton JWT simple et sécurisé (HMAC SHA256)
function generate_jwt(array $payload, int $ttl_seconds = 2592000): string { // 30 jours
    $header = ['alg' => 'HS256', 'typ' => 'JWT'];
    $payload['exp'] = time() + $ttl_seconds;
    $payload['iat'] = time();

    $base64Header = rtrim(strtr(base64_encode(json_encode($header)), '+/', '-_'), '=');
    $base64Payload = rtrim(strtr(base64_encode(json_encode($payload)), '+/', '-_'), '=');
    $signature = hash_hmac('sha256', $base64Header . '.' . $base64Payload, JWT_SECRET, true);
    $base64Signature = rtrim(strtr(base64_encode($signature), '+/', '-_'), '=');

    return $base64Header . '.' . $base64Payload . '.' . $base64Signature;
}

// Valider le jeton JWT
function verify_jwt(string $jwt): ?array {
    $parts = explode('.', $jwt);
    if (count($parts) !== 3) {
        return null;
    }

    [$base64Header, $base64Payload, $base64Signature] = $parts;
    $expectedSignature = hash_hmac('sha256', $base64Header . '.' . $base64Payload, JWT_SECRET, true);
    $base64ExpectedSignature = rtrim(strtr(base64_encode($expectedSignature), '+/', '-_'), '=');

    if (!hash_equals($base64ExpectedSignature, $base64Signature)) {
        return null;
    }

    $payload = json_decode(base64_decode(strtr($base64Payload, '-_', '+/')), true);
    if (!is_array($payload) || !isset($payload['exp']) || $payload['exp'] < time()) {
        return null;
    }

    return $payload;
}

// Obtenir l'utilisateur connecté via l'en-tête Authorization: Bearer <token>
function get_authenticated_user(): array {
    $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (!preg_match('/Bearer\s+(\S+)/i', $authHeader, $matches)) {
        json_response(['error' => 'Non authentifié. Veuillez vous connecter.'], 401);
    }

    $token = $matches[1];
    $payload = verify_jwt($token);
    if (!$payload || !isset($payload['uid'])) {
        json_response(['error' => 'Session expirée ou invalide. Veuillez vous reconnecter.'], 401);
    }

    $pdo = get_pdo();
    $stmt = $pdo->prepare('SELECT id, email, display_name, plan, ai_quota_used, ai_quota_limit, created_at FROM users WHERE id = ?');
    $stmt->execute([$payload['uid']]);
    $user = $stmt->fetch();

    if (!$user) {
        json_response(['error' => 'Utilisateur introuvable.'], 401);
    }

    return $user;
}
