<?php
/**
 * ShrimPredict - Flask AI API Configuration
 */

$rawBaseUrl = getenv('SHRIMP_AI_BASE_URL')
    ?: (getenv('NGROK_BASE_URL') ?: 'http://127.0.0.1:5001');
$rawBaseUrl = rtrim(trim($rawBaseUrl), '/');

// Strip any trailing endpoint paths (like /predict, /count, /scan) if user entered full endpoint instead of root URL
$cleanBaseUrl = preg_replace('#/(predict|scan|count|pipeline|detect-preview)$#i', '', $rawBaseUrl);

$FLASK_BASE_URL = $cleanBaseUrl ?: 'http://127.0.0.1:5001';
$NGROK_BASE_URL = $FLASK_BASE_URL;

// Define Constants & Global Variables for Flask Endpoints
if (!defined('FLASK_BASE_URL')) {
    define('FLASK_BASE_URL', $FLASK_BASE_URL);
}

if (!defined('FLASK_SHRIMP_COUNT_URL')) {
    $countUrl = getenv('SHRIMP_AI_COUNT_URL') ?: FLASK_BASE_URL . '/count';
    // Clean up if it was configured as .../predict/count
    $countUrl = preg_replace('#/predict/count$#i', '/count', $countUrl);
    define('FLASK_SHRIMP_COUNT_URL', $countUrl);
}

if (!defined('FLASK_DISEASE_PREDICT_URL')) {
    $predictUrl = getenv('SHRIMP_AI_API_URL') ?: FLASK_BASE_URL . '/predict';
    define('FLASK_DISEASE_PREDICT_URL', $predictUrl);
}

if (!defined('FLASK_PREDICT_URL')) {
    define('FLASK_PREDICT_URL', FLASK_DISEASE_PREDICT_URL);
}

// Global variable fallbacks
$FLASK_URL = FLASK_SHRIMP_COUNT_URL;
$FLASK_SHRIMP_COUNT_URL = FLASK_SHRIMP_COUNT_URL;
$FLASK_DISEASE_PREDICT_URL = FLASK_DISEASE_PREDICT_URL;
$FLASK_PREDICT_URL = FLASK_PREDICT_URL;
