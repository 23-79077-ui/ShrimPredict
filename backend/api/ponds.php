<?php
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../utils/notifications_helper.php';

header('Access-Control-Allow-Origin: *');
header('Content-Type: application/json; charset=UTF-8');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

$database = new Database();
$conn = $database->getConnection();

if (!$conn) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Database connection failed.']);
    exit;
}

function ensurePondMonitoringColumns($conn) {
    $columns = $conn->query('SHOW COLUMNS FROM ponds')->fetchAll(PDO::FETCH_COLUMN);
    $needed = [
        'area_sqm' => 'ALTER TABLE ponds ADD COLUMN area_sqm INT DEFAULT NULL',
        'dimensions' => 'ALTER TABLE ponds ADD COLUMN dimensions VARCHAR(100) DEFAULT NULL',
        'stocking_density' => 'ALTER TABLE ponds ADD COLUMN stocking_density INT DEFAULT NULL',
        'pl_count' => 'ALTER TABLE ponds ADD COLUMN pl_count INT DEFAULT NULL',
        'stocking_date' => 'ALTER TABLE ponds ADD COLUMN stocking_date DATE DEFAULT NULL',
        'growth_percentage' => 'ALTER TABLE ponds ADD COLUMN growth_percentage DECIMAL(5,2) DEFAULT NULL',
        'disease_detection' => 'ALTER TABLE ponds ADD COLUMN disease_detection VARCHAR(150) DEFAULT NULL',
        'disease_confidence' => 'ALTER TABLE ponds ADD COLUMN disease_confidence DECIMAL(5,2) DEFAULT NULL',
        'harvest_readiness' => 'ALTER TABLE ponds ADD COLUMN harvest_readiness DECIMAL(5,2) DEFAULT NULL',
        'expected_harvest_date' => 'ALTER TABLE ponds ADD COLUMN expected_harvest_date DATE DEFAULT NULL',
        'feed_today_kg' => 'ALTER TABLE ponds ADD COLUMN feed_today_kg DECIMAL(10,2) DEFAULT NULL',
        'total_feed_kg' => 'ALTER TABLE ponds ADD COLUMN total_feed_kg DECIMAL(10,2) DEFAULT NULL',
        'latest_image' => 'ALTER TABLE ponds ADD COLUMN latest_image VARCHAR(255) DEFAULT NULL',
        'assigned_caretaker_name' => 'ALTER TABLE ponds ADD COLUMN assigned_caretaker_name VARCHAR(100) DEFAULT NULL',
        'shrimp_weight_g' => 'ALTER TABLE ponds ADD COLUMN shrimp_weight_g DECIMAL(6,2) DEFAULT 18.50',
        'cycle_target_feed_kg' => 'ALTER TABLE ponds ADD COLUMN cycle_target_feed_kg DECIMAL(10,2) DEFAULT 800.00',
        'remaining_feed_kg' => 'ALTER TABLE ponds ADD COLUMN remaining_feed_kg DECIMAL(10,2) DEFAULT 155.00',
        'is_active' => 'ALTER TABLE ponds ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1',
        'operational_status' => 'ALTER TABLE ponds ADD COLUMN operational_status VARCHAR(20) NOT NULL DEFAULT "Active"',
    ];

    foreach ($needed as $column => $sql) {
        if (!in_array($column, $columns, true)) {
            try {
                $conn->exec($sql);
            } catch (Throwable $e) {}
        }
    }

    if (in_array('location', $columns, true)) {
        try {
            $conn->exec('ALTER TABLE ponds DROP COLUMN location');
        } catch (Throwable $e) {}
    }
    try {
        $conn->exec("ALTER TABLE ponds MODIFY COLUMN status VARCHAR(20) DEFAULT 'Unmonitored'");
    } catch (Throwable $e) {}
}

function tableExists($conn, $tableName) {
    try {
        $stmt = $conn->prepare('SHOW TABLES LIKE :table_name');
        $stmt->execute([':table_name' => $tableName]);
        return (bool)$stmt->fetchColumn();
    } catch (Throwable $e) {
        return false;
    }
}

function columnExists($conn, $tableName, $columnName) {
    try {
        $stmt = $conn->prepare("SHOW COLUMNS FROM `{$tableName}` LIKE :column_name");
        $stmt->execute([':column_name' => $columnName]);
        return (bool)$stmt->fetch(PDO::FETCH_ASSOC);
    } catch (Throwable $e) {
        return false;
    }
}

function countTableReferences($conn, $tableName, $columnName, $value) {
    if (!tableExists($conn, $tableName) || !columnExists($conn, $tableName, $columnName)) {
        return 0;
    }

    $stmt = $conn->prepare("SELECT COUNT(*) FROM `{$tableName}` WHERE `{$columnName}` = :value");
    $stmt->execute([':value' => $value]);
    return (int)$stmt->fetchColumn();
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    try {
        ensurePondMonitoringColumns($conn);
        $stmt = $conn->query('
            SELECT p.*, 
                   GROUP_CONCAT(DISTINCT u_cp.id ORDER BY u_cp.full_name SEPARATOR ",") AS caretaker_ids,
                   COALESCE(NULLIF(TRIM(p.assigned_caretaker_name), ""), GROUP_CONCAT(DISTINCT u_cp.full_name ORDER BY u_cp.full_name SEPARATOR ", "), u_legacy.full_name, "Unassigned") AS caretaker_name,
                   COALESCE(SUBSTRING_INDEX(GROUP_CONCAT(DISTINCT u_cp.id ORDER BY u_cp.full_name SEPARATOR ","), ",", 1), u_legacy.id) AS caretaker_id
            FROM ponds p
            LEFT JOIN caretaker_ponds cp ON p.id = cp.pond_id
            LEFT JOIN users u_cp ON cp.user_id = u_cp.id
            LEFT JOIN users u_legacy ON p.id = u_legacy.pond_id
            GROUP BY p.id
            ORDER BY p.pond_name ASC
        ');
        $rawPonds = $stmt->fetchAll(PDO::FETCH_ASSOC);

        $targetDate = isset($_GET['date']) && trim($_GET['date']) !== '' ? trim($_GET['date']) : date('Y-m-d');
        $feedStmt = $conn->prepare('
            SELECT pond_id,
                   COALESCE(SUM(CASE WHEN DATE(record_date) = :target_date THEN amount_kg ELSE 0 END), 0) AS feed_today_kg,
                   COALESCE(SUM(amount_kg), 0) AS total_feed_kg,
                   MAX(record_date) AS latest_feed_date
            FROM feeding_records
            GROUP BY pond_id
        ');
        $feedStmt->execute([':target_date' => $targetDate]);
        $feedByPond = [];
        foreach ($feedStmt->fetchAll(PDO::FETCH_ASSOC) as $feedRow) {
            $feedByPond[(int)$feedRow['pond_id']] = $feedRow;
        }

        // Fetch latest authoritative harvest predictions to ensure Pond Reports & Harvest Forecast always match
        $harvestByPond = [];
        if (tableExists($conn, 'harvest_predictions')) {
            try {
                $harvestStmt = $conn->query('
                    SELECT hp.*
                    FROM harvest_predictions hp
                    INNER JOIN (
                        SELECT pond_id, MAX(id) AS latest_id
                        FROM harvest_predictions
                        GROUP BY pond_id
                    ) latest ON latest.latest_id = hp.id
                ');
                foreach ($harvestStmt->fetchAll(PDO::FETCH_ASSOC) as $hRow) {
                    $harvestByPond[(int)$hRow['pond_id']] = $hRow;
                }
            } catch (Throwable $e) {}
        }

        // Fetch latest Average Body Weight (ABW in grams) per pond from feeding records
        $abwByPond = [];
        if (tableExists($conn, 'feeding_records')) {
            try {
                $abwStmt = $conn->query('
                    SELECT fr.pond_id, fr.shrimp_weight_grams
                    FROM feeding_records fr
                    INNER JOIN (
                        SELECT pond_id, MAX(id) AS latest_id
                        FROM feeding_records
                        WHERE shrimp_weight_grams IS NOT NULL AND shrimp_weight_grams > 0
                        GROUP BY pond_id
                    ) latest ON latest.latest_id = fr.id
                ');
                foreach ($abwStmt->fetchAll(PDO::FETCH_ASSOC) as $abwRow) {
                    $abwByPond[(int)$abwRow['pond_id']] = (float)$abwRow['shrimp_weight_grams'];
                }
            } catch (Throwable $e) {}
        }

        $diseaseStmt = $conn->query('
            SELECT dr.*
            FROM disease_reports dr
            INNER JOIN (
                SELECT pond_name, MAX(id) AS latest_id
                FROM disease_reports
                WHERE pond_name IS NOT NULL
                  AND pond_name <> ""
                  AND disease_name IS NOT NULL
                  AND disease_name <> ""
                  AND disease_name <> "Unknown Disease"
                GROUP BY pond_name
            ) latest ON latest.latest_id = dr.id
        ');
        $diseaseByPondName = [];
        foreach ($diseaseStmt->fetchAll(PDO::FETCH_ASSOC) as $diseaseRow) {
            $diseaseByPondName[strtolower(trim($diseaseRow['pond_name']))] = $diseaseRow;
        }

        $now = new DateTime();
        $totalFeedSum = 0;
        $totalAgeSum = 0;
        $healthyCount = 0;
        $warningCount = 0;
        $criticalCount = 0;
        $diseaseAlertsCount = 0;

        $ponds = [];
        foreach ($rawPonds as $p) {
            $pondId = (int)$p['id'];
            $feedRow = $feedByPond[$pondId] ?? null;
            $diseaseRow = $diseaseByPondName[strtolower(trim((string)$p['pond_name']))] ?? null;

            $disease = $diseaseRow['disease_name'] ?? ($p['disease_detection'] ?? null);
            $diseaseConfidence = $diseaseRow && is_numeric($diseaseRow['confidence_score'])
                ? (float)$diseaseRow['confidence_score']
                : (is_numeric($p['disease_confidence'] ?? null) ? (float)$p['disease_confidence'] : 0.0);

            $status = $p['status'] ?? null;
            if (!$status || $status === 'Healthy' || $status === 'Unmonitored') {
                $tempVal = is_numeric($p['temperature'] ?? null) && (float)$p['temperature'] > 0 ? (float)$p['temperature'] : null;
                $phVal = is_numeric($p['ph_level'] ?? null) && (float)$p['ph_level'] > 0 ? (float)$p['ph_level'] : null;
                $doVal = is_numeric($p['dissolved_oxygen'] ?? null) && (float)$p['dissolved_oxygen'] > 0 ? (float)$p['dissolved_oxygen'] : null;
                $hasDisease = $disease && !in_array(strtolower($disease), ['healthy', 'none', 'no disease detected', 'clear'], true);
                if ($hasDisease || ($doVal !== null && $doVal < 5.0) || ($tempVal !== null && $tempVal >= 33.0)) {
                    $status = 'Critical';
                } else if (($phVal !== null && ($phVal < 7.2 || $phVal > 8.4)) || ($doVal !== null && $doVal < 5.8)) {
                    $status = 'Warning';
                } else if ($tempVal !== null || $phVal !== null || $doVal !== null) {
                    $status = 'Healthy';
                } else {
                    $status = 'Unmonitored';
                }
            }
            if ($status === 'Healthy') $healthyCount++;
            else if ($status === 'Warning') $warningCount++;
            else if ($status === 'Critical') $criticalCount++;

            $stockingDateStr = !empty($p['stocking_date']) ? $p['stocking_date'] : null;
            $ageDays = null;

            $diseaseNormalized = strtolower((string)($disease ?? ''));
            if ($diseaseNormalized !== '' && $diseaseNormalized !== 'healthy' && $diseaseNormalized !== 'none') {
                $diseaseAlertsCount++;
            }

            $hRow = $harvestByPond[$pondId] ?? null;
            $abwVal = $abwByPond[$pondId] ?? null;

            // Harmonize with Harvest Forecast (15,000 kg standard baseline)
            $cycleTarget = 15000.0;
            if ($hRow && (float)$hRow['total_feed_consumed_kg'] > 0) {
                $totalFeed = (float)$hRow['total_feed_consumed_kg'];
                $cycleTarget = (float)($hRow['feed_reference_kg'] ?? 15000.0);
                $remainingFeed = max(0.0, round($cycleTarget - $totalFeed, 2));
            } else {
                $dbTotalFeed = is_numeric($p['total_feed_kg'] ?? null) ? (float)$p['total_feed_kg'] : 0.0;
                $loggedTotalFeed = $feedRow ? (float)$feedRow['total_feed_kg'] : 0.0;
                $totalFeed = max($dbTotalFeed, $loggedTotalFeed);
                $remainingFeed = max(0.0, round($cycleTarget - $totalFeed, 2));
            }

            $feedToday = $feedRow && (float)$feedRow['feed_today_kg'] > 0
                ? (float)$feedRow['feed_today_kg']
                : (is_numeric($p['feed_today_kg'] ?? null) ? (float)$p['feed_today_kg'] : 0.0);
            $totalFeedSum += $feedToday;

            // Determine accurate Average Body Weight (ABW in grams)
            if ($abwVal !== null && $abwVal > 0) {
                $shrimpWeight = $abwVal;
            } else if ($hRow && (float)$hRow['average_weight'] > 0) {
                $shrimpWeight = (float)$hRow['average_weight'];
            } else if (is_numeric($p['shrimp_weight_g'] ?? null) && (float)$p['shrimp_weight_g'] > 0 && (float)$p['shrimp_weight_g'] != 18.5) {
                $shrimpWeight = (float)$p['shrimp_weight_g'];
            } else {
                $shrimpWeight = ($totalFeed > 0 ? 15.0 : 0.0);
            }

            $feedProgress = min(100.0, $hRow ? (float)$hRow['feed_progress_percentage'] : ($cycleTarget > 0 ? round(($totalFeed / $cycleTarget) * 100, 2) : 0));

            // Strict Harvest Readiness Criteria:
            // 1. Feeding consumption target must reach 15,000 kg (feed progress >= 100%)
            // 2. Average body weight from weekly sampling must reach 23.0 grams up (23g+)
            // Regardless of Day of Culture (DOC 90+), a pond CANNOT be Ready to Harvest until both are satisfied.
            $hasTargetFeed = ($totalFeed >= 15000.0) || ($cycleTarget > 0 && $totalFeed >= $cycleTarget && $totalFeed >= 12000.0);
            $hasTargetWeight = ($shrimpWeight >= 23.0);

            if ($hasTargetFeed && $hasTargetWeight) {
                $readinessCategory = 'Ready to Harvest';
                $readiness = 100.0;
            } else if ($totalFeed >= 12750.0 && $shrimpWeight >= 20.0) {
                $readinessCategory = 'Nearly Ready';
                $readiness = round(min(95.0, ($totalFeed / 15000.0) * 100), 2);
            } else if ($totalFeed >= 9000.0 || $shrimpWeight >= 15.0) {
                $readinessCategory = 'Developing';
                $readiness = round(min(85.0, ($totalFeed / 15000.0) * 100), 2);
            } else {
                $readinessCategory = 'Not Ready';
                $readiness = round(min(50.0, ($totalFeed / 15000.0) * 100), 2);
            }

            // Calculate Day of Culture (DOC) capped at harvest date once ready to harvest
            if ($stockingDateStr) {
                $stockingDt = new DateTime($stockingDateStr);
                $endDt = $now;
                if ($hasTargetFeed && $hasTargetWeight) {
                    if (!empty($p['expected_harvest_date'])) {
                        $endDt = new DateTime($p['expected_harvest_date']);
                    } else if (!empty($feedRow['latest_feed_date'])) {
                        $endDt = new DateTime($feedRow['latest_feed_date']);
                    }
                }
                $ageDays = $stockingDt->diff($endDt)->days + 1;
                $totalAgeSum += $ageDays;
            }

            $rawStatus = trim((string)($p['status'] ?? ''));
            $isInactive = (strtolower($rawStatus) === 'inactive') 
                || (isset($p['is_active']) && (int)$p['is_active'] === 0)
                || (isset($p['operational_status']) && strtolower(trim($p['operational_status'])) === 'inactive')
                || empty($stockingDateStr);
            $operationalStatus = $isInactive ? 'Inactive' : 'Active';

            $ponds[] = [
                'id' => $pondId,
                'pond_name' => $p['pond_name'],
                'temperature' => is_numeric($p['temperature'] ?? null) ? (float)$p['temperature'] : null,
                'ph_level' => is_numeric($p['ph_level'] ?? null) ? (float)$p['ph_level'] : null,
                'salinity' => is_numeric($p['salinity'] ?? null) ? (float)$p['salinity'] : null,
                'dissolved_oxygen' => is_numeric($p['dissolved_oxygen'] ?? null) ? (float)$p['dissolved_oxygen'] : null,
                'water_level' => is_numeric($p['water_level'] ?? null) ? (float)$p['water_level'] : null,
                'status' => $status,
                'operational_status' => $operationalStatus,
                'is_active' => !$isInactive,
                'area_sqm' => is_numeric($p['area_sqm'] ?? null) ? (int)$p['area_sqm'] : null,
                'dimensions' => $p['dimensions'] ?? null,
                'stocking_density' => is_numeric($p['stocking_density'] ?? null) ? (int)$p['stocking_density'] : null,
                'pl_count' => is_numeric($p['pl_count'] ?? null) ? (int)$p['pl_count'] : null,
                'stocking_date' => $stockingDateStr,
                'current_age_days' => $ageDays,
                'doc' => $ageDays,
                'shrimp_weight_g' => $shrimpWeight,
                'cycle_target_feed_kg' => $cycleTarget,
                'remaining_feed_kg' => $remainingFeed,
                'feed_progress_percentage' => $feedProgress,
                'growth_percentage' => is_numeric($p['growth_percentage'] ?? null) ? (float)$p['growth_percentage'] : null,
                'disease_detection' => $disease,
                'disease_confidence' => $diseaseConfidence,
                'harvest_readiness' => $readiness,
                'harvest_readiness_status' => $readinessCategory,
                'target_yield_kg' => $hRow ? (float)$hRow['baseline_harvest_kg'] : null,
                'adjusted_harvest_kg' => $hRow ? (float)$hRow['adjusted_harvest_kg'] : null,
                'predicted_harvest_tons' => $hRow ? (float)$hRow['predicted_harvest_tons'] : null,
                'expected_harvest_date' => !empty($p['expected_harvest_date']) ? $p['expected_harvest_date'] : null,
                'feed_today_kg' => $feedToday,
                'total_feed_kg' => $totalFeed,
                'latest_feed_date' => $feedRow['latest_feed_date'] ?? null,
                'latest_image' => $diseaseRow['image_path'] ?? (!empty($p['latest_image']) ? $p['latest_image'] : null),
                'assigned_caretaker_name' => $hRow['caretaker_names'] ?? $p['caretaker_name'],
                'assigned_caretaker_id' => is_numeric($p['caretaker_id'] ?? null) ? (int)$p['caretaker_id'] : null
            ];
        }

        $totalPonds = count($ponds);
        $avgFeedToday = $totalPonds > 0 ? round($totalFeedSum / $totalPonds, 1) : 0;
        $agedPonds = count(array_filter($ponds, fn($pond) => $pond['current_age_days'] !== null));
        $avgPondAge = $agedPonds > 0 ? round($totalAgeSum / $agedPonds) : 0;

        $healthyPct = $totalPonds > 0 ? round(($healthyCount / $totalPonds) * 100) : 0;
        $warningPct = $totalPonds > 0 ? round(($warningCount / $totalPonds) * 100) : 0;
        $criticalPct = $totalPonds > 0 ? (100 - $healthyPct - $warningPct) : 0;

        echo json_encode([
            'success' => true,
            'ponds' => $ponds,
            'summary' => [
                'total_ponds' => $totalPonds,
                'healthy_ponds' => $healthyCount,
                'warning_ponds' => $warningCount,
                'critical_ponds' => $criticalCount,
                'average_feed_today' => $avgFeedToday,
                'average_pond_age' => $avgPondAge,
                'disease_alerts' => $diseaseAlertsCount,
                'pie_chart' => [
                    'healthy_pct' => $healthyPct,
                    'warning_pct' => $warningPct,
                    'critical_pct' => $criticalPct
                ]
            ]
        ]);
        exit;

    } catch (PDOException $e) {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Error fetching ponds: ' . $e->getMessage()]);
        exit;
    }
} else if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $data = json_decode(file_get_contents('php://input'), true) ?: $_POST;
    $action = isset($data['action']) ? trim((string)$data['action']) : 'create';

    if ($action === 'update') {
        ensurePondMonitoringColumns($conn);

        $pondId = isset($data['id']) ? (int)$data['id'] : 0;
        $pondName = trim((string)($data['pond_name'] ?? ''));
        $caretakerId = isset($data['assigned_caretaker_id']) && $data['assigned_caretaker_id'] !== ''
            ? (int)$data['assigned_caretaker_id']
            : null;

        if ($pondId <= 0 || $pondName === '') {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Pond ID and pond name are required.']);
            exit;
        }

        $caretakerName = null;
        if ($caretakerId !== null) {
            $userStmt = $conn->prepare('SELECT id, full_name FROM users WHERE id = :id AND LOWER(role) = "caretaker" AND status <> "Archived" LIMIT 1');
            $userStmt->execute([':id' => $caretakerId]);
            $caretaker = $userStmt->fetch(PDO::FETCH_ASSOC);
            if (!$caretaker) {
                http_response_code(400);
                echo json_encode(['success' => false, 'message' => 'Selected caretaker was not found.']);
                exit;
            }
            $caretakerName = $caretaker['full_name'];
        }

        try {
            $conn->beginTransaction();

            $updateFields = [
                'pond_name = :pond_name',
                'assigned_caretaker_name = :assigned_caretaker_name',
            ];
            $params = [
                ':pond_name' => $pondName,
                ':assigned_caretaker_name' => $caretakerName,
                ':id' => $pondId,
            ];

            if (isset($data['area_sqm']) && is_numeric($data['area_sqm'])) {
                $updateFields[] = 'area_sqm = :area_sqm';
                $params[':area_sqm'] = (int)$data['area_sqm'];
            }
            if (array_key_exists('dimensions', $data)) {
                $updateFields[] = 'dimensions = :dimensions';
                $params[':dimensions'] = trim((string)$data['dimensions']) ?: null;
            }
            if (isset($data['stocking_density']) && is_numeric($data['stocking_density'])) {
                $updateFields[] = 'stocking_density = :stocking_density';
                $params[':stocking_density'] = (int)$data['stocking_density'];
            }
            $plInput = $data['pl_count'] ?? $data['post_larvae'] ?? null;
            if ($plInput !== null && is_numeric($plInput)) {
                $updateFields[] = 'pl_count = :pl_count';
                $params[':pl_count'] = (int)$plInput;
            }
            if (isset($data['stocking_date']) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $data['stocking_date'])) {
                $updateFields[] = 'stocking_date = :stocking_date';
                $params[':stocking_date'] = $data['stocking_date'];
            }
            if (isset($data['shrimp_weight_g']) && is_numeric($data['shrimp_weight_g'])) {
                $updateFields[] = 'shrimp_weight_g = :shrimp_weight_g';
                $params[':shrimp_weight_g'] = (float)$data['shrimp_weight_g'];
            }
            if (isset($data['cycle_target_feed_kg']) && is_numeric($data['cycle_target_feed_kg'])) {
                $updateFields[] = 'cycle_target_feed_kg = :cycle_target_feed_kg';
                $params[':cycle_target_feed_kg'] = (float)$data['cycle_target_feed_kg'];
            }
            if (isset($data['remaining_feed_kg']) && is_numeric($data['remaining_feed_kg'])) {
                $updateFields[] = 'remaining_feed_kg = :remaining_feed_kg';
                $params[':remaining_feed_kg'] = (float)$data['remaining_feed_kg'];
            }

            $stmt = $conn->prepare('UPDATE ponds SET ' . implode(', ', $updateFields) . ' WHERE id = :id');
            $stmt->execute($params);

            $removePondAssignments = $conn->prepare('DELETE FROM caretaker_ponds WHERE pond_id = :pond_id');
            $removePondAssignments->execute([':pond_id' => $pondId]);

            $clearLegacy = $conn->prepare('UPDATE users SET pond_id = NULL WHERE pond_id = :pond_id');
            $clearLegacy->execute([':pond_id' => $pondId]);

            if ($caretakerId !== null) {
                $assignStmt = $conn->prepare('INSERT INTO caretaker_ponds (user_id, pond_id) VALUES (:user_id, :pond_id)');
                $assignStmt->execute([':user_id' => $caretakerId, ':pond_id' => $pondId]);

                $legacyStmt = $conn->prepare('UPDATE users SET pond_id = :pond_id WHERE id = :user_id');
                $legacyStmt->execute([':pond_id' => $pondId, ':user_id' => $caretakerId]);
            }

            $conn->commit();
            echo json_encode(['success' => true, 'message' => 'Pond updated successfully']);
        } catch (Throwable $e) {
            if ($conn->inTransaction()) {
                $conn->rollBack();
            }
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Error updating pond: ' . $e->getMessage()]);
        }
        exit;
    }

    if ($action === 'delete') {
        $pondId = isset($data['id']) ? (int)$data['id'] : 0;
        if ($pondId <= 0) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Valid pond ID is required.']);
            exit;
        }

        $pondStmt = $conn->prepare('SELECT id, pond_name FROM ponds WHERE id = :id LIMIT 1');
        $pondStmt->execute([':id' => $pondId]);
        $pond = $pondStmt->fetch(PDO::FETCH_ASSOC);
        if (!$pond) {
            http_response_code(404);
            echo json_encode(['success' => false, 'message' => 'Pond not found.']);
            exit;
        }

        $pondName = $pond['pond_name'];
        $references = [
            'disease reports' => countTableReferences($conn, 'disease_reports', 'pond_name', $pondName),
            'feeding records' => countTableReferences($conn, 'feeding_records', 'pond_id', $pondId),
            'alerts' => countTableReferences($conn, 'alerts', 'affected_pond_name', $pondName) + countTableReferences($conn, 'alerts', 'pond_name', $pondName),
            'harvest records' => countTableReferences($conn, 'harvest_predictions', 'pond_id', $pondId),
            'maintenance reports' => countTableReferences($conn, 'maintenance_reports', 'pond_id', $pondId) + countTableReferences($conn, 'maintenance_reports', 'pond_name', $pondName),
            'caretaker assignments' => countTableReferences($conn, 'caretaker_ponds', 'pond_id', $pondId) + countTableReferences($conn, 'users', 'pond_id', $pondId),
        ];
        $blocking = array_filter($references, fn($count) => $count > 0);

        if (!empty($blocking)) {
            http_response_code(409);
            $parts = [];
            foreach ($blocking as $label => $count) {
                $parts[] = "{$count} {$label}";
            }
            echo json_encode([
                'success' => false,
                'message' => 'This pond cannot be deleted because it is referenced by ' . implode(', ', $parts) . '.'
            ]);
            exit;
        }

        $deleteStmt = $conn->prepare('DELETE FROM ponds WHERE id = :id');
        $deleteStmt->execute([':id' => $pondId]);

        echo json_encode(['success' => true, 'message' => 'Pond deleted successfully']);
        exit;
    }

    $providedName = trim((string)($data['pond_name'] ?? ''));

    if (empty($providedName) || $providedName === 'Pond' || preg_match('/^Pond\s*\d+$/i', $providedName)) {
        // Compute next sequence name (A1, A2, A3, B1, B2, B3, C1, C2, C3...)
        $countStmt = $conn->query("SELECT COUNT(*) FROM ponds");
        $totalPonds = (int)$countStmt->fetchColumn();

        $letters = range('A', 'Z');
        $letterIdx = floor($totalPonds / 3);
        $numberIdx = ($totalPonds % 3) + 1;
        $letter = $letters[$letterIdx % 26];
        if ($letterIdx >= 26) {
            $letter .= (floor($letterIdx / 26));
        }
        $pondName = "Pond {$letter}{$numberIdx}";
    } else {
        $pondName = $providedName;
    }
    $caretakerId = isset($data['assigned_caretaker_id']) && $data['assigned_caretaker_id'] !== ''
        ? (int)$data['assigned_caretaker_id']
        : null;
    $caretakerName = null;
    if ($caretakerId !== null) {
        $userStmt = $conn->prepare('SELECT id, full_name FROM users WHERE id = :id AND LOWER(role) = "caretaker" AND status <> "Archived" LIMIT 1');
        $userStmt->execute([':id' => $caretakerId]);
        $caretaker = $userStmt->fetch(PDO::FETCH_ASSOC);
        if (!$caretaker) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Selected caretaker was not found.']);
            exit;
        }
        $caretakerName = $caretaker['full_name'];
    } else if (isset($data['assigned_caretaker_name']) && trim((string)$data['assigned_caretaker_name']) !== '') {
        $caretakerName = trim((string)$data['assigned_caretaker_name']);
    } else if (isset($data['recorded_by_name']) && trim((string)$data['recorded_by_name']) !== '') {
        $caretakerName = trim((string)$data['recorded_by_name']);
    }

    // Do NOT set dummy data. New ponds start with NULL parameters and Unmonitored status.
    ensurePondMonitoringColumns($conn);
    $status = 'Unmonitored';
    $temp = isset($data['temperature']) ? (float)$data['temperature'] : null;
    $ph = isset($data['ph_level']) ? (float)$data['ph_level'] : null;
    $salinity = isset($data['salinity']) ? (float)$data['salinity'] : null;
    $do = isset($data['dissolved_oxygen']) ? (float)$data['dissolved_oxygen'] : null;
    $waterLevel = isset($data['water_level']) ? (float)$data['water_level'] : null;
    $areaSqm = isset($data['area_sqm']) ? (int)$data['area_sqm'] : 500;
    $dimensions = isset($data['dimensions']) && trim((string)$data['dimensions']) !== '' ? trim((string)$data['dimensions']) : null;
    $stockingDensity = isset($data['stocking_density']) && is_numeric($data['stocking_density']) ? (int)$data['stocking_density'] : null;
    $plRaw = $data['pl_count'] ?? $data['post_larvae'] ?? null;
    $plCount = $plRaw !== null && is_numeric($plRaw) ? (int)$plRaw : null;
    $stockingDate = $data['stocking_date'] ?? date('Y-m-d');
    $growthPct = isset($data['growth_percentage']) ? (float)$data['growth_percentage'] : null;
    $diseaseDetection = null;
    $diseaseConf = 0.0;
    $harvestReadiness = 0.0;
    $expectedHarvest = date('Y-m-d', strtotime('+90 days'));
    $feedToday = 0.0;
    $totalFeed = 0.0;

    try {
        $conn->beginTransaction();

        $stmt = $conn->prepare('
            INSERT INTO ponds (
                pond_name, temperature, ph_level, salinity, dissolved_oxygen, water_level, status,
                area_sqm, dimensions, stocking_density, pl_count, stocking_date, growth_percentage, disease_detection, disease_confidence, harvest_readiness,
                expected_harvest_date, feed_today_kg, total_feed_kg, assigned_caretaker_name, created_at
            ) VALUES (
                :pond_name, :temperature, :ph_level, :salinity, :dissolved_oxygen, :water_level, :status,
                :area_sqm, :dimensions, :stocking_density, :pl_count, :stocking_date, :growth_percentage, :disease_detection, :disease_confidence, :harvest_readiness,
                :expected_harvest_date, :feed_today_kg, :total_feed_kg, :assigned_caretaker_name, NOW()
            )
        ');
        $stmt->execute([
            ':pond_name' => $pondName,
            ':temperature' => $temp,
            ':ph_level' => $ph,
            ':salinity' => $salinity,
            ':dissolved_oxygen' => $do,
            ':water_level' => $waterLevel,
            ':status' => $status,
            ':area_sqm' => $areaSqm,
            ':dimensions' => $dimensions,
            ':stocking_density' => $stockingDensity,
            ':pl_count' => $plCount,
            ':stocking_date' => $stockingDate,
            ':growth_percentage' => $growthPct,
            ':disease_detection' => $diseaseDetection,
            ':disease_confidence' => $diseaseConf,
            ':harvest_readiness' => $harvestReadiness,
            ':expected_harvest_date' => $expectedHarvest,
            ':feed_today_kg' => $feedToday,
            ':total_feed_kg' => $totalFeed,
            ':assigned_caretaker_name' => $caretakerName
        ]);
        $pondId = (int)$conn->lastInsertId();

        if ($caretakerId !== null) {
            $assignStmt = $conn->prepare('INSERT INTO caretaker_ponds (user_id, pond_id) VALUES (:user_id, :pond_id)');
            $assignStmt->execute([':user_id' => $caretakerId, ':pond_id' => $pondId]);

            $legacyStmt = $conn->prepare('UPDATE users SET pond_id = :pond_id WHERE id = :user_id');
            $legacyStmt->execute([':pond_id' => $pondId, ':user_id' => $caretakerId]);
        }

        $conn->commit();
    } catch (Throwable $e) {
        if ($conn->inTransaction()) {
            $conn->rollBack();
        }
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Error creating pond: ' . $e->getMessage()]);
        exit;
    }

    $notifActor = $caretakerName ?: 'Admin';
    $notifMsg = "{$notifActor} created {$pondName} (Status: {$status}, Growth: {$growthPct}%).";
    createNotification($conn, 'Pond Status Logged', $notifMsg, $notifActor, 'water_quality', $pondName);

    echo json_encode(['success' => true, 'message' => 'Pond created successfully', 'id' => $pondId]);
}
