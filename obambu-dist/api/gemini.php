<?php
/**
 * CARNETIER - Proxy API Gemini pour Obambu (PHP 8.4)
 * 
 * Exécute les requêtes multimodales vers Google Gemini avec :
 * - Chaîne de secours des modèles : gemini-2.5-flash -> gemini-2.5-flash-lite -> gemini-2.0-flash
 * - Google Search Grounding activé pour l'accès web
 * - Contrôle et décompte des quotas IA par utilisateur
 */

declare(strict_types=1);

require_once __DIR__ . '/../config.php';
init_cors();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    json_response(['error' => 'Méthode non autorisée'], 405);
}

// Vérifier l'utilisateur
$user = get_authenticated_user();
$userId = $user['id'];
$pdo = get_pdo();

// Contrôler le quota de requêtes IA pour le plan de l'utilisateur
if ($user['plan'] === 'free' && (int)$user['ai_quota_used'] >= (int)$user['ai_quota_limit']) {
    json_response([
        'error' => 'Quota IA mensuel atteint pour votre plan. Passez au plan Pro pour des requêtes illimitées !',
        'quota_exceeded' => true,
    ], 429);
}

$rawInput = file_get_contents('php://input');
$data = json_decode($rawInput, true);
if (!is_array($data)) {
    json_response(['error' => 'Payload JSON invalide'], 400);
}

$prompt = (string)($data['prompt'] ?? '');
$systemInstruction = (string)($data['systemInstruction'] ?? '');
$enableSearch = !empty($data['enableSearch']);

if (empty($prompt)) {
    json_response(['error' => 'Le prompt est requis.'], 400);
}

if (!defined('GEMINI_API_KEY') || empty(GEMINI_API_KEY) || GEMINI_API_KEY === 'votre_cle_api_gemini_ici') {
    json_response(['error' => 'La clé GEMINI_API_KEY n\'est pas configurée dans config.php sur le serveur.'], 500);
}

// Chaîne de modèles avec fallback en cas d'erreur 429
$modelsToTry = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];

$lastError = 'Échec de la requête vers Gemini';
$successResponse = null;
$usedModel = null;

foreach ($modelsToTry as $model) {
    $apiUrl = sprintf(
        'https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent?key=%s',
        urlencode($model),
        urlencode(GEMINI_API_KEY)
    );

    $contents = [
        [
            'role' => 'user',
            'parts' => [
                ['text' => $prompt]
            ]
        ]
    ];

    $payload = [
        'contents' => $contents,
        'generationConfig' => [
            'temperature' => 0.7,
            'maxOutputTokens' => 2048,
        ]
    ];

    if (!empty($systemInstruction)) {
        $payload['systemInstruction'] = [
            'parts' => [
                ['text' => $systemInstruction]
            ]
        ];
    }

    if ($enableSearch) {
        $payload['tools'] = [
            ['googleSearch' => (object)[]]
        ];
    }

    $ch = curl_init($apiUrl);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => json_encode($payload),
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
        ],
        CURLOPT_TIMEOUT => 40,
        CURLOPT_SSL_VERIFYPEER => true,
    ]);

    $responseRaw = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    curl_close($ch);

    if ($curlErr) {
        $lastError = 'Erreur réseau cURL: ' . $curlErr;
        continue;
    }

    $responseJson = json_decode((string)$responseRaw, true);

    if ($httpCode === 200 && is_array($responseJson)) {
        $candidate = $responseJson['candidates'][0] ?? null;
        $responseText = '';
        if (isset($candidate['content']['parts']) && is_array($candidate['content']['parts'])) {
            foreach ($candidate['content']['parts'] as $part) {
                if (!empty($part['text'])) {
                    $responseText .= $part['text'];
                }
            }
        }

        // Extraire les sources Google Search Grounding si présentes
        $sources = [];
        $grounding = $candidate['groundingMetadata'] ?? null;
        if (is_array($grounding)) {
            $chunks = $grounding['groundingChunks'] ?? [];
            foreach ($chunks as $chunk) {
                if (!empty($chunk['web']['uri']) && !empty($chunk['web']['title'])) {
                    $sources[] = [
                        'title' => $chunk['web']['title'],
                        'url' => $chunk['web']['uri'],
                    ];
                }
            }
        }

        $successResponse = [
            'text' => $responseText,
            'sources' => $sources,
            'modelUsed' => $model,
        ];
        $usedModel = $model;
        break;
    }

    if ($httpCode === 429) {
        $lastError = sprintf('Quota dépassé pour le modèle %s (HTTP 429)', $model);
        continue; // Passe au modèle suivant de la chaîne de secours
    }

    $errMsg = $responseJson['error']['message'] ?? ('HTTP ' . $httpCode);
    $lastError = sprintf('Erreur Gemini (%s): %s', $model, $errMsg);
}

if (!$successResponse) {
    json_response(['error' => $lastError], 500);
}

// Incrémenter le quota utilisé par l'utilisateur
$upd = $pdo->prepare('UPDATE users SET ai_quota_used = ai_quota_used + 1 WHERE id = ?');
$upd->execute([$userId]);

json_response([
    'success' => true,
    'result' => $successResponse,
    'quota' => [
        'used' => (int)$user['ai_quota_used'] + 1,
        'limit' => (int)$user['ai_quota_limit'],
    ],
]);
