<?php
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../utils/notifications_helper.php';
header('Access-Control-Allow-Origin: *');
header('Content-Type: application/json; charset=UTF-8');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(200); exit; }

$database = new Database();
$conn = $database->getConnection();

if (!$conn) {
    http_response_code(500);
    echo json_encode(['success' => false, 'message' => 'Database connection failed.']);
    exit;
}

$ensureFeedingTable = function ($conn): void {
    $conn->exec(
        "CREATE TABLE IF NOT EXISTS feeding_records (
            id INT AUTO_INCREMENT PRIMARY KEY,
            pond_id INT NOT NULL,
            amount_kg DECIMAL(10,2) NOT NULL,
            feed_type VARCHAR(100) NOT NULL,
            feeding_time VARCHAR(20) DEFAULT NULL,
            product_code VARCHAR(20) DEFAULT NULL,
            has_vitamin TINYINT(1) DEFAULT 0,
            vitamin_name VARCHAR(150) DEFAULT NULL,
            shrimp_weight_grams DECIMAL(8,2) DEFAULT NULL,
            tray_count INT DEFAULT 4,
            tray_feed_grams DECIMAL(10,2) DEFAULT NULL,
            total_tray_feed_grams DECIMAL(10,2) DEFAULT NULL,
            broadcast_feed_kg DECIMAL(10,3) DEFAULT NULL,
            tray_monitoring_status VARCHAR(150) DEFAULT NULL,
            record_date DATE NOT NULL,
            notes TEXT,
            recorded_by_name VARCHAR(100) DEFAULT NULL,
            user_id INT DEFAULT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (pond_id) REFERENCES ponds(id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
            INDEX idx_feeding_date (record_date)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
    );

    try {
        $columnsStmt = $conn->query('SHOW COLUMNS FROM feeding_records');
        $columns = $columnsStmt->fetchAll(PDO::FETCH_COLUMN);
    } catch (Throwable $e) {
        $columns = [];
    }

    $migrations = [
        ['feeding_time', "ALTER TABLE feeding_records ADD COLUMN feeding_time VARCHAR(20) DEFAULT NULL"],
        ['product_code', "ALTER TABLE feeding_records ADD COLUMN product_code VARCHAR(20) DEFAULT NULL"],
        ['has_vitamin', "ALTER TABLE feeding_records ADD COLUMN has_vitamin TINYINT(1) DEFAULT 0"],
        ['vitamin_name', "ALTER TABLE feeding_records ADD COLUMN vitamin_name VARCHAR(150) DEFAULT NULL"],
        ['shrimp_weight_grams', "ALTER TABLE feeding_records ADD COLUMN shrimp_weight_grams DECIMAL(8,2) DEFAULT NULL"],
        ['tray_count', "ALTER TABLE feeding_records ADD COLUMN tray_count INT DEFAULT 4"],
        ['tray_feed_grams', "ALTER TABLE feeding_records ADD COLUMN tray_feed_grams DECIMAL(10,2) DEFAULT NULL"],
        ['total_tray_feed_grams', "ALTER TABLE feeding_records ADD COLUMN total_tray_feed_grams DECIMAL(10,2) DEFAULT NULL"],
        ['broadcast_feed_kg', "ALTER TABLE feeding_records ADD COLUMN broadcast_feed_kg DECIMAL(10,3) DEFAULT NULL"],
        ['amount_grams', "ALTER TABLE feeding_records ADD COLUMN amount_grams DECIMAL(10,2) DEFAULT NULL"],
        ['tray_monitoring_status', "ALTER TABLE feeding_records ADD COLUMN tray_monitoring_status VARCHAR(150) DEFAULT NULL"],
        ['remaining_tray_feed_grams', "ALTER TABLE feeding_records ADD COLUMN remaining_tray_feed_grams DECIMAL(10,2) DEFAULT NULL"],
        ['remaining_feed_kg', "ALTER TABLE feeding_records ADD COLUMN remaining_feed_kg DECIMAL(10,3) DEFAULT NULL"],
        ['consumption_percentage', "ALTER TABLE feeding_records ADD COLUMN consumption_percentage DECIMAL(5,2) DEFAULT NULL"],
        ['recommended_next_feed_kg', "ALTER TABLE feeding_records ADD COLUMN recommended_next_feed_kg DECIMAL(10,2) DEFAULT NULL"],
        ['record_date', "ALTER TABLE feeding_records ADD COLUMN record_date DATE NOT NULL DEFAULT (CURRENT_DATE)"],
        ['recorded_by_name', "ALTER TABLE feeding_records ADD COLUMN recorded_by_name VARCHAR(100) DEFAULT NULL"],
        ['user_id', "ALTER TABLE feeding_records ADD COLUMN user_id INT DEFAULT NULL"],
        ['created_at', "ALTER TABLE feeding_records ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"],
    ];

    foreach ($migrations as [$column, $sql]) {
        if (!in_array($column, $columns, true)) {
            try {
                $conn->exec($sql);
            } catch (Throwable $e) {
                // Ignore if the column already exists or SQL is not supported.
            }
        }
    }

    // Ensure column widths are adequate for detailed status strings
    try {
        $conn->exec("ALTER TABLE feeding_records MODIFY COLUMN tray_monitoring_status VARCHAR(150) DEFAULT NULL");
        $conn->exec("ALTER TABLE feeding_records MODIFY COLUMN vitamin_name VARCHAR(150) DEFAULT NULL");
    } catch (Throwable $e) {
        // Ignore if modify is not needed or fails
    }
};

$ensureFeedingTable($conn);

function syncPondFeedTotals($conn, $pondId) {
    if (!$pondId) return;
    try {
        $syncStmt = $conn->prepare("
            UPDATE ponds SET
                feed_today_kg = (
                    SELECT COALESCE(SUM(amount_kg), 0)
                    FROM feeding_records
                    WHERE pond_id = :p1 AND record_date = CURDATE()
                ),
                total_feed_kg = (
                    SELECT COALESCE(SUM(amount_kg), 0)
                    FROM feeding_records
                    WHERE pond_id = :p2
                )
            WHERE id = :p3
        ");
        $syncStmt->execute([':p1' => $pondId, ':p2' => $pondId, ':p3' => $pondId]);

        // Auto-transition operational_status to 'Ready to Harvest' if criteria (>=15,000 kg feed & >=23.0 g ABW) met
        $pCheck = $conn->prepare('SELECT total_feed_kg, shrimp_weight_g, operational_status FROM ponds WHERE id = :p LIMIT 1');
        $pCheck->execute([':p' => $pondId]);
        $pRow = $pCheck->fetch(PDO::FETCH_ASSOC);
        if ($pRow) {
            $abw = (float)($pRow['shrimp_weight_g'] ?? 0);
            try {
                $wqStmt = $conn->prepare('SELECT shrimp_weight_g FROM water_quality_records WHERE pond_id = :p AND shrimp_weight_g > 0 ORDER BY record_date DESC, id DESC LIMIT 1');
                $wqStmt->execute([':p' => $pondId]);
                $wqAbw = $wqStmt->fetchColumn();
                if ($wqAbw !== false && (float)$wqAbw > 0) $abw = (float)$wqAbw;
            } catch (Throwable $ignored) {}

            $opLower = strtolower(trim((string)($pRow['operational_status'] ?? '')));
            if ((float)($pRow['total_feed_kg'] ?? 0) >= 15000.0 && $abw >= 23.0 && !in_array($opLower, ['harvesting in progress', 'recently harvested', 'harvested'], true)) {
                $conn->prepare("UPDATE ponds SET operational_status = 'Ready to Harvest' WHERE id = :p")->execute([':p' => $pondId]);
            }
        }
    } catch (Throwable $e) {}
}

$rawBody = file_get_contents('php://input');
$data = json_decode($rawBody, true);
if (!is_array($data)) {
    $data = [];
}
if (empty($data)) {
    $data = $_POST;
}

// -------------------------------------------------------------
// DELETE HANDLER: HTTP DELETE or POST action=delete
// -------------------------------------------------------------
if ($_SERVER['REQUEST_METHOD'] === 'DELETE' || ($_SERVER['REQUEST_METHOD'] === 'POST' && ($data['action'] ?? '') === 'delete')) {
    $recordId = (int)($data['id'] ?? $data['record_id'] ?? ($_GET['id'] ?? 0));
    if ($recordId <= 0) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Valid feeding record ID is required for deletion.']);
        exit;
    }

    try {
        $getPond = $conn->prepare('SELECT pond_id FROM feeding_records WHERE id = :id');
        $getPond->execute([':id' => $recordId]);
        $delPondId = (int)$getPond->fetchColumn();

        $delStmt = $conn->prepare('DELETE FROM feeding_records WHERE id = :id');
        $delStmt->execute([':id' => $recordId]);

        if ($delPondId > 0) {
            syncPondFeedTotals($conn, $delPondId);
        }

        echo json_encode(['success' => true, 'message' => 'Feeding record removed successfully.']);
        exit;
    } catch (Throwable $e) {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Error deleting feeding record: ' . $e->getMessage()]);
        exit;
    }
}

// -------------------------------------------------------------
// POST / PUT HANDLER: INSERT OR UPDATE
// -------------------------------------------------------------
if ($_SERVER['REQUEST_METHOD'] === 'POST' || $_SERVER['REQUEST_METHOD'] === 'PUT') {
    $recordId = isset($data['record_id']) ? (int)$data['record_id'] : (isset($data['id']) ? (int)$data['id'] : 0);
    $action = isset($data['action']) ? trim((string)$data['action']) : '';
    $isUpdate = ($action === 'update' || $_SERVER['REQUEST_METHOD'] === 'PUT' || ($recordId > 0 && !empty($data['is_update'])));

    $pondId = isset($data['pond_id']) ? (int)$data['pond_id'] : 0;
    $amountGrams = isset($data['amount_grams']) && is_numeric($data['amount_grams']) ? (float)$data['amount_grams'] : null;
    $amountKg = isset($data['amount_kg']) && is_numeric($data['amount_kg']) ? (float)$data['amount_kg'] : null;

    if ($amountGrams !== null && $amountKg === null) {
        $amountKg = round($amountGrams / 1000.0, 3);
    } elseif ($amountKg !== null && $amountGrams === null) {
        $amountGrams = round($amountKg * 1000.0, 1);
    } elseif ($amountGrams === null && $amountKg === null) {
        $amountKg = 0.0;
        $amountGrams = 0.0;
    }
    $feedingTime = isset($data['feeding_time']) ? trim((string)$data['feeding_time']) : '';
    $productCode = isset($data['product_code']) ? trim((string)$data['product_code']) : '';
    $normalizedProduct = strtolower($productCode);
    if (in_array($normalizedProduct, ['starter', 'starter feed', 'sf-001', 'sf001', 'starter pro'], true)) {
        $productCode = 'Starter';
    } elseif (in_array($normalizedProduct, ['grower', 'grower feed', 'gf-001', 'gf001', 'grower plus'], true)) {
        $productCode = 'Grower';
    }
    $vitaminName = isset($data['vitamin_name']) ? trim((string)$data['vitamin_name']) : (isset($data['vitamin']) ? trim((string)$data['vitamin']) : 'None');
    if ($vitaminName === '') {
        $vitaminName = 'None';
    }
    $hasVitamin = ($vitaminName && $vitaminName !== 'None') ? 1 : (isset($data['has_vitamin']) ? (int)$data['has_vitamin'] : 0);
    $recordDate = isset($data['record_date']) && trim((string)$data['record_date']) !== '' ? trim((string)$data['record_date']) : date('Y-m-d');
    $notes = isset($data['notes']) ? trim((string)$data['notes']) : '';
    $recordedByName = isset($data['recorded_by_name']) ? trim((string)$data['recorded_by_name']) : (isset($data['recorded_by']) ? trim((string)$data['recorded_by']) : '');
    $userId = isset($data['user_id']) ? (int)$data['user_id'] : 0;
    $shrimpWeightGrams = isset($data['shrimp_weight_grams']) && is_numeric($data['shrimp_weight_grams']) ? (float)$data['shrimp_weight_grams'] : null;
    $trayCount = isset($data['tray_count']) && is_numeric($data['tray_count']) ? (int)$data['tray_count'] : 4;
    $trayFeedGrams = isset($data['tray_feed_grams']) && is_numeric($data['tray_feed_grams']) ? (float)$data['tray_feed_grams'] : null;
    $totalTrayFeedGrams = isset($data['total_tray_feed_grams']) && is_numeric($data['total_tray_feed_grams']) ? (float)$data['total_tray_feed_grams'] : null;
    $broadcastFeedKg = isset($data['broadcast_feed_kg']) && is_numeric($data['broadcast_feed_kg']) ? (float)$data['broadcast_feed_kg'] : null;
    $trayMonitoringStatus = isset($data['tray_monitoring_status']) ? trim((string)$data['tray_monitoring_status']) : '';

    // Correct Subtraction Logic for Feeding Trays:
    // Total Scheduled Feed (kg) = input ($amountKg)
    // Total Trays Feed (kg) = (Grams per Tray * 4) / 1000 (80g = 0.08kg for Growout)
    // Broadcast Feed (kg) = Total Scheduled Feed (kg) - Total Trays Feed (kg)
    $isNursery = !empty($data['is_nursery']) || $trayCount === 0;
    if ($isNursery) {
        $trayCount = 0;
        $trayFeedGrams = 0.00;
        $totalTrayFeedGrams = 0.00;
        $broadcastFeedKg = $amountKg;
    } else {
        $trayCount = 4;
        if ($trayFeedGrams === null || $trayFeedGrams <= 0) {
            $trayFeedGrams = 20.00;
        }
        $totalTrayFeedGrams = $trayFeedGrams * $trayCount;
        $totalTrayFeedKg = $totalTrayFeedGrams / 1000.0;
        if ($broadcastFeedKg === null) {
            $broadcastFeedKg = max(0.000, round($amountKg - $totalTrayFeedKg, 3));
        }
    }

    // Farm SOP: 5 daily feedings. Vitamins can be consumed across all feedings in both Nursery and Grow-out stages.
    if (!$pondId || $amountKg < 0 || !$feedingTime || !$productCode) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Pond, valid amount (>= 0), feeding time, and product code are required.']);
        exit;
    }

    // Role check: Allow both caretaker and admin accounts
    $recordingUser = null;
    if ($userId > 0) {
        try {
            $userStmt = $conn->prepare('SELECT id, full_name, role, status FROM users WHERE id = :id LIMIT 1');
            $userStmt->execute([':id' => $userId]);
            $recordingUser = $userStmt->fetch(PDO::FETCH_ASSOC);
        } catch (Throwable $e) {
            $recordingUser = null;
        }
    }

    if ($recordingUser && !in_array($recordingUser['role'], ['caretaker', 'admin'], true)) {
        http_response_code(403);
        echo json_encode(['success' => false, 'message' => 'Only caretakers or administrators can log or modify feeding records.']);
        exit;
    }

    if ($recordedByName === '' && $recordingUser) {
        $recordedByName = $recordingUser['full_name'] ?? 'Caretaker';
    }

    // Tateh feed products accepted by the feeding log.
    $validCodes = ['Starter', 'Grower'];
    if (!in_array($productCode, $validCodes, true)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Product code must be Starter or Grower.']);
        exit;
    }

    // Stop feeding records if pond is already Ready to Harvest / Harvesting / Harvested
    if (!$isUpdate) {
        try {
            $harvestCheckStmt = $conn->prepare('SELECT pond_name, status, operational_status, total_feed_kg, shrimp_weight_g FROM ponds WHERE id = :p LIMIT 1');
            $harvestCheckStmt->execute([':p' => $pondId]);
            $pondRow = $harvestCheckStmt->fetch(PDO::FETCH_ASSOC);
            if ($pondRow) {
                $opLower = strtolower(trim((string)($pondRow['operational_status'] ?? '')));
                $stLower = strtolower(trim((string)($pondRow['status'] ?? '')));

                // Compute live feed sum & latest ABW so stale cached columns never bypass the lock
                $liveFeedKg = (float)($pondRow['total_feed_kg'] ?? 0);
                try {
                    $sumStmt = $conn->prepare('SELECT COALESCE(SUM(amount_kg), 0) FROM feeding_records WHERE pond_id = :p');
                    $sumStmt->execute([':p' => $pondId]);
                    $liveFeedKg = max($liveFeedKg, (float)$sumStmt->fetchColumn());
                } catch (Throwable $ignored) {}

                $liveAbw = (float)($pondRow['shrimp_weight_g'] ?? 0);
                try {
                    $wqStmt = $conn->prepare('SELECT shrimp_weight_g FROM water_quality_records WHERE pond_id = :p AND shrimp_weight_g > 0 ORDER BY record_date DESC, id DESC LIMIT 1');
                    $wqStmt->execute([':p' => $pondId]);
                    $wqVal = $wqStmt->fetchColumn();
                    if ($wqVal !== false && (float)$wqVal > 0) $liveAbw = (float)$wqVal;
                } catch (Throwable $ignored) {}

                $predReady = false;
                try {
                    $hpStmt = $conn->prepare('SELECT readiness_status, average_weight FROM harvest_predictions WHERE pond_id = :p ORDER BY updated_at DESC, id DESC LIMIT 1');
                    $hpStmt->execute([':p' => $pondId]);
                    $hpRow = $hpStmt->fetch(PDO::FETCH_ASSOC);
                    if ($hpRow) {
                        if (strtolower(trim((string)($hpRow['readiness_status'] ?? ''))) === 'ready to harvest') {
                            $predReady = true;
                        }
                        if ((float)($hpRow['average_weight'] ?? 0) > 0 && $liveAbw <= 0) {
                            $liveAbw = (float)$hpRow['average_weight'];
                        }
                    }
                } catch (Throwable $ignored) {}

                $isReadyByMetrics = ($liveFeedKg >= 15000.0 && $liveAbw >= 23.0);
                if (
                    in_array($opLower, ['ready to harvest', 'ready for harvest', 'harvesting in progress', 'recently harvested'], true) ||
                    in_array($stLower, ['ready to harvest', 'harvested'], true) ||
                    $predReady ||
                    $isReadyByMetrics
                ) {
                    http_response_code(400);
                    echo json_encode([
                        'success' => false,
                        'harvest_stopped' => true,
                        'message' => 'Feeding is stopped because ' . ($pondRow['pond_name'] ?? 'this pond') . ' is already Ready to Harvest.',
                    ]);
                    exit;
                }
            }
        } catch (Throwable $e) {}
    }

    // Missed Day Integrity Check:
    // If inserting for today (or future date), verify that previous days in culture cycle were not missed.
    $todayStr = date('Y-m-d');
    if (!$isUpdate && $recordDate >= $todayStr) {
        try {
            $pondStmt = $conn->prepare('SELECT stocking_date FROM ponds WHERE id = :p LIMIT 1');
            $pondStmt->execute([':p' => $pondId]);
            $stockingDate = $pondStmt->fetchColumn() ?: '2000-01-01';

            if ($stockingDate < $todayStr) {
                $recStmt = $conn->prepare('SELECT DISTINCT record_date FROM feeding_records WHERE pond_id = :p AND record_date >= :s AND record_date < :t');
                $recStmt->execute([':p' => $pondId, ':s' => $stockingDate, ':t' => $todayStr]);
                $recDates = $recStmt->fetchAll(PDO::FETCH_COLUMN);
                $recMap = array_flip($recDates);

                $missedDates = [];
                $curr = strtotime($stockingDate);
                $end = strtotime('-1 day', strtotime($todayStr));
                while ($curr <= $end) {
                    $dStr = date('Y-m-d', $curr);
                    if (!isset($recMap[$dStr])) {
                        $missedDates[] = $dStr;
                    }
                    $curr = strtotime('+1 day', $curr);
                }

                if (!empty($missedDates)) {
                    $earliestMissed = $missedDates[0];
                    http_response_code(400);
                    echo json_encode([
                        'success' => false,
                        'locked' => true,
                        'message' => "Today's logs are locked because you have missed feeding logs starting on {$earliestMissed}. Please make up for lost logged days first.",
                        'missed_date' => $earliestMissed,
                        'first_missed_date' => $earliestMissed,
                        'missed_dates' => array_slice($missedDates, 0, 30),
                        'total_missed_count' => count($missedDates)
                    ]);
                    exit;
                }
            }
        } catch (Throwable $e) {}
    }

    try {
        $columnsStmt = $conn->query('SHOW COLUMNS FROM feeding_records');
        $columns = $columnsStmt->fetchAll(PDO::FETCH_COLUMN);
    } catch (Throwable $e) {
        $columns = [];
    }
    $hasRecordedByName = in_array('recorded_by_name', $columns, true);
    $hasUserId = in_array('user_id', $columns, true);
    $hasCreatedAt = in_array('created_at', $columns, true);
    $hasVitaminName = in_array('vitamin_name', $columns, true);
    $hasShrimpWeightGrams = in_array('shrimp_weight_grams', $columns, true);
    $hasTrayCount = in_array('tray_count', $columns, true);
    $hasTrayFeedGrams = in_array('tray_feed_grams', $columns, true);
    $hasTotalTrayFeedGrams = in_array('total_tray_feed_grams', $columns, true);
    $hasBroadcastFeedKg = in_array('broadcast_feed_kg', $columns, true);
    $hasAmountGrams = in_array('amount_grams', $columns, true);
    $hasTrayMonitoringStatus = in_array('tray_monitoring_status', $columns, true);
    $hasRemainingTrayFeedGrams = in_array('remaining_tray_feed_grams', $columns, true);
    $hasRemainingFeedKg = in_array('remaining_feed_kg', $columns, true);
    $hasConsumptionPct = in_array('consumption_percentage', $columns, true);
    $hasRecommendedNextFeed = in_array('recommended_next_feed_kg', $columns, true);

    $remainingTrayGrams = isset($data['remaining_tray_feed_grams']) && is_numeric($data['remaining_tray_feed_grams'])
        ? max(0.0, (float)$data['remaining_tray_feed_grams'])
        : null;
    $remainingFeedKgInput = isset($data['remaining_feed_kg']) && is_numeric($data['remaining_feed_kg'])
        ? max(0.0, (float)$data['remaining_feed_kg'])
        : null;

    if ($remainingTrayGrams !== null && $remainingFeedKgInput === null) {
        $remainingFeedKgInput = round($remainingTrayGrams / 1000.0, 3);
    } elseif ($remainingFeedKgInput !== null && $remainingTrayGrams === null) {
        $remainingTrayGrams = round($remainingFeedKgInput * 1000.0, 2);
    }

    $consumptionPct = null;
    if (isset($data['consumption_percentage']) && is_numeric($data['consumption_percentage'])) {
        $consumptionPct = round(max(0.0, min(100.0, (float)$data['consumption_percentage'])), 2);
    } elseif ($remainingTrayGrams !== null && $totalTrayFeedGrams > 0) {
        $consumedRatio = max(0.0, min(1.0, ($totalTrayFeedGrams - min($totalTrayFeedGrams, $remainingTrayGrams)) / $totalTrayFeedGrams));
        $consumptionPct = round($consumedRatio * 100.0, 2);
    } elseif ($remainingFeedKgInput !== null && $amountKg > 0) {
        $consumedRatio = max(0.0, min(1.0, ($amountKg - min($amountKg, $remainingFeedKgInput)) / $amountKg));
        $consumptionPct = round($consumedRatio * 100.0, 2);
    } elseif (stripos($trayMonitoringStatus, 'Consumed') !== false) {
        $consumptionPct = 100.00;
        $remainingTrayGrams = $remainingTrayGrams ?? 0.0;
        $remainingFeedKgInput = $remainingFeedKgInput ?? 0.0;
    }

    $recommendedNextFeedKg = null;
    if (isset($data['recommended_next_feed_kg']) && is_numeric($data['recommended_next_feed_kg'])) {
        $recommendedNextFeedKg = round(max(0.0, (float)$data['recommended_next_feed_kg']), 2);
    } elseif ($consumptionPct !== null) {
        if ($consumptionPct >= 95.0) {
            $recommendedNextFeedKg = round($amountKg + 1.0, 2);
        } elseif ($consumptionPct >= 75.0) {
            $recommendedNextFeedKg = round($amountKg, 2);
        } else {
            $recommendedNextFeedKg = round(max(0.5, $amountKg - 2.0), 2);
        }
    }

    // -------------------------------------------------------------
    // UPDATE EXISTING RECORD
    // -------------------------------------------------------------
    if ($isUpdate && $recordId > 0) {
        $updateFields = [
            'pond_id = :pond_id',
            'amount_kg = :amount_kg',
            'feed_type = :feed_type',
            'feeding_time = :feeding_time',
            'product_code = :product_code',
            'has_vitamin = :has_vitamin',
            'record_date = :record_date',
            'notes = :notes'
        ];
        $updateParams = [
            ':id' => $recordId,
            ':pond_id' => $pondId,
            ':amount_kg' => $amountKg,
            ':feed_type' => 'Tateh - ' . $productCode,
            ':feeding_time' => $feedingTime,
            ':product_code' => $productCode,
            ':has_vitamin' => $hasVitamin,
            ':record_date' => $recordDate,
            ':notes' => $notes,
        ];

        if ($hasAmountGrams) {
            $updateFields[] = 'amount_grams = :amount_grams';
            $updateParams[':amount_grams'] = $amountGrams;
        }

        if ($hasVitaminName) {
            $updateFields[] = 'vitamin_name = :vitamin_name';
            $updateParams[':vitamin_name'] = $vitaminName;
        }
        if ($hasShrimpWeightGrams) {
            $updateFields[] = 'shrimp_weight_grams = :shrimp_weight_grams';
            $updateParams[':shrimp_weight_grams'] = $shrimpWeightGrams;
        }
        if ($hasTrayCount) {
            $updateFields[] = 'tray_count = :tray_count';
            $updateParams[':tray_count'] = $trayCount;
        }
        if ($hasTrayFeedGrams) {
            $updateFields[] = 'tray_feed_grams = :tray_feed_grams';
            $updateParams[':tray_feed_grams'] = $trayFeedGrams;
        }
        if ($hasTotalTrayFeedGrams) {
            $updateFields[] = 'total_tray_feed_grams = :total_tray_feed_grams';
            $updateParams[':total_tray_feed_grams'] = $totalTrayFeedGrams;
        }
        if ($hasBroadcastFeedKg) {
            $updateFields[] = 'broadcast_feed_kg = :broadcast_feed_kg';
            $updateParams[':broadcast_feed_kg'] = $broadcastFeedKg;
        }
        if ($hasTrayMonitoringStatus) {
            $updateFields[] = 'tray_monitoring_status = :tray_monitoring_status';
            $updateParams[':tray_monitoring_status'] = $trayMonitoringStatus;
        }
        if ($hasRecordedByName && $recordedByName) {
            $updateFields[] = 'recorded_by_name = :recorded_by_name';
            $updateParams[':recorded_by_name'] = $recordedByName;
        }

        try {
            $updateSql = 'UPDATE feeding_records SET ' . implode(', ', $updateFields) . ' WHERE id = :id';
            $stmt = $conn->prepare($updateSql);
            $stmt->execute($updateParams);

            syncPondFeedTotals($conn, $pondId);

            echo json_encode(['success' => true, 'message' => 'Feeding record updated successfully.', 'id' => $recordId]);
            exit;
        } catch (Throwable $e) {
            http_response_code(500);
            echo json_encode(['success' => false, 'message' => 'Failed to update feeding record: ' . $e->getMessage()]);
            exit;
        }
    }

    // -------------------------------------------------------------
    // INSERT NEW RECORD (Supports Past & Current Dates)
    // -------------------------------------------------------------
    $insertFields = ['pond_id', 'amount_kg', 'feed_type', 'feeding_time', 'product_code', 'has_vitamin', 'record_date', 'notes'];
    $placeholders = [':pond_id', ':amount_kg', ':feed_type', ':feeding_time', ':product_code', ':has_vitamin', ':record_date', ':notes'];
    $params = [
        ':pond_id' => $pondId,
        ':amount_kg' => $amountKg,
        ':feed_type' => 'Tateh - ' . $productCode,
        ':feeding_time' => $feedingTime,
        ':product_code' => $productCode,
        ':has_vitamin' => $hasVitamin,
        ':record_date' => $recordDate,
        ':notes' => $notes,
    ];

    if ($hasVitaminName) {
        $insertFields[] = 'vitamin_name';
        $placeholders[] = ':vitamin_name';
        $params[':vitamin_name'] = $vitaminName;
    }

    if ($hasShrimpWeightGrams) {
        $insertFields[] = 'shrimp_weight_grams';
        $placeholders[] = ':shrimp_weight_grams';
        $params[':shrimp_weight_grams'] = $shrimpWeightGrams;
    }

    if ($hasTrayCount) {
        $insertFields[] = 'tray_count';
        $placeholders[] = ':tray_count';
        $params[':tray_count'] = $trayCount;
    }

    if ($hasTrayFeedGrams) {
        $insertFields[] = 'tray_feed_grams';
        $placeholders[] = ':tray_feed_grams';
        $params[':tray_feed_grams'] = $trayFeedGrams;
    }

    if ($hasTotalTrayFeedGrams) {
        $insertFields[] = 'total_tray_feed_grams';
        $placeholders[] = ':total_tray_feed_grams';
        $params[':total_tray_feed_grams'] = $totalTrayFeedGrams;
    }

    if ($hasBroadcastFeedKg) {
        $insertFields[] = 'broadcast_feed_kg';
        $placeholders[] = ':broadcast_feed_kg';
        $params[':broadcast_feed_kg'] = $broadcastFeedKg;
    }

    if ($hasAmountGrams) {
        $insertFields[] = 'amount_grams';
        $placeholders[] = ':amount_grams';
        $params[':amount_grams'] = $amountGrams;
    }

    if ($hasTrayMonitoringStatus) {
        $insertFields[] = 'tray_monitoring_status';
        $placeholders[] = ':tray_monitoring_status';
        $params[':tray_monitoring_status'] = $trayMonitoringStatus;
    }

    if ($hasRemainingTrayFeedGrams) {
        $insertFields[] = 'remaining_tray_feed_grams';
        $placeholders[] = ':remaining_tray_feed_grams';
        $params[':remaining_tray_feed_grams'] = $remainingTrayGrams;
    }

    if ($hasRemainingFeedKg) {
        $insertFields[] = 'remaining_feed_kg';
        $placeholders[] = ':remaining_feed_kg';
        $params[':remaining_feed_kg'] = $remainingFeedKgInput;
    }

    if ($hasConsumptionPct) {
        $insertFields[] = 'consumption_percentage';
        $placeholders[] = ':consumption_percentage';
        $params[':consumption_percentage'] = $consumptionPct;
    }

    if ($hasRecommendedNextFeed) {
        $insertFields[] = 'recommended_next_feed_kg';
        $placeholders[] = ':recommended_next_feed_kg';
        $params[':recommended_next_feed_kg'] = $recommendedNextFeedKg;
    }

    if ($hasRecordedByName) {
        $insertFields[] = 'recorded_by_name';
        $placeholders[] = ':recorded_by_name';
        $params[':recorded_by_name'] = $recordedByName ?: 'Caretaker';
    }

    if ($hasUserId) {
        $insertFields[] = 'user_id';
        $placeholders[] = ':user_id';
        $params[':user_id'] = $userId > 0 ? $userId : null;
    }

    if (!$hasRecordedByName && !$hasUserId && $recordedByName) {
        $params[':notes'] = trim($notes . ($notes ? ' | ' : '') . 'Recorded by: ' . $recordedByName);
    }

    if (!$hasCreatedAt) {
        $insertFields[] = 'created_at';
        $placeholders[] = ':created_at';
        $params[':created_at'] = date('Y-m-d H:i:s');
    }

    try {
        $stmt = $conn->prepare(
            'INSERT INTO feeding_records (' . implode(', ', $insertFields) . ') VALUES (' . implode(', ', $placeholders) . ')'
        );
        $stmt->execute($params);
        $newId = $conn->lastInsertId();

        syncPondFeedTotals($conn, $pondId);

        // Helper to notify admin of caretaker feeding action
        $pondName = 'Pond #' . $pondId;
        try {
            $pondStmt = $conn->prepare("SELECT pond_name FROM ponds WHERE id = :pid");
            $pondStmt->execute([':pid' => $pondId]);
            if ($row = $pondStmt->fetch(PDO::FETCH_ASSOC)) {
                if (!empty($row['pond_name'])) $pondName = $row['pond_name'];
            }
        } catch (Throwable $e) {}

        $cName = $recordedByName ?: 'Caretaker';
        $notifMsg = "{$cName} logged {$amountKg}kg of {$productCode} feed for {$pondName} on {$recordDate} at {$feedingTime}.";
        createNotification($conn, 'Feeding Record Logged', $notifMsg, $cName, 'feeding', $pondName, $userId ?: null);

        http_response_code(201);
        echo json_encode([
            'success' => true,
            'message' => 'Feeding record saved.',
            'id' => $newId,
            'consumption_percentage' => $consumptionPct,
            'remaining_tray_feed_grams' => $remainingTrayGrams,
            'remaining_feed_kg' => $remainingFeedKgInput,
            'recommended_next_feed_kg' => $recommendedNextFeedKg,
        ]);
        exit;
    } catch (Throwable $e) {
        $fallbackStmt = $conn->prepare(
            'INSERT INTO feeding_records (pond_id, amount_kg, amount_grams, feed_type, feeding_time, product_code, has_vitamin, record_date, notes) VALUES (:pond_id, :amount_kg, :amount_grams, :feed_type, :feeding_time, :product_code, :has_vitamin, :record_date, :notes)'
        );
        $fallbackStmt->execute([
            ':pond_id' => $pondId,
            ':amount_kg' => $amountKg,
            ':amount_grams' => $amountGrams,
            ':feed_type' => 'Tateh - ' . $productCode,
            ':feeding_time' => $feedingTime,
            ':product_code' => $productCode,
            ':has_vitamin' => $hasVitamin,
            ':record_date' => $recordDate,
            ':notes' => $notes,
        ]);
        $newId = $conn->lastInsertId();

        syncPondFeedTotals($conn, $pondId);

        $cName = $recordedByName ?: 'Caretaker';
        $notifMsg = "{$cName} logged {$amountKg}kg of {$productCode} feed for Pond #{$pondId} on {$recordDate} at {$feedingTime}.";
        createNotification($conn, 'Feeding Record Logged', $notifMsg, $cName, 'feeding', 'Pond #' . $pondId, $userId ?: null);

        http_response_code(201);
        echo json_encode(['success' => true, 'message' => 'Feeding record saved with fallback insert.', 'id' => $newId]);
        exit;
    }
}

// GET Missed Days Status Check
if (isset($_GET['action']) && $_GET['action'] === 'check_missed_days') {
    $pondId = (int)($_GET['pond_id'] ?? 0);
    $targetDate = !empty($_GET['target_date']) ? $_GET['target_date'] : date('Y-m-d');

    if ($pondId <= 0) {
        // Return missed days status for all active ponds
        $pondsStmt = $conn->query("SELECT id, pond_name, stocking_date, status FROM ponds WHERE status != 'Archived' AND stocking_date IS NOT NULL");
        $allPonds = $pondsStmt ? $pondsStmt->fetchAll(PDO::FETCH_ASSOC) : [];

        $recStmt = $conn->prepare('SELECT pond_id, record_date, COUNT(DISTINCT feeding_time) as slot_count FROM feeding_records WHERE record_date < :t GROUP BY pond_id, record_date');
        $recStmt->execute([':t' => $targetDate]);
        $allRecs = $recStmt ? $recStmt->fetchAll(PDO::FETCH_ASSOC) : [];

        $pondSlotCounts = [];
        foreach ($allRecs as $r) {
            $pId = (int)$r['pond_id'];
            $rDate = $r['record_date'];
            if (!isset($pondSlotCounts[$pId])) $pondSlotCounts[$pId] = [];
            $pondSlotCounts[$pId][$rDate] = (int)$r['slot_count'];
        }

        $pondsMissedInfo = [];
        foreach ($allPonds as $p) {
            $pId = (int)$p['id'];
            $sDate = $p['stocking_date'] ?? '2000-01-01';
            $pMissed = [];
            if ($sDate < $targetDate) {
                $curr = strtotime($sDate);
                $end = strtotime('-1 day', strtotime($targetDate));
                $pSlots = $pondSlotCounts[$pId] ?? [];
                while ($curr <= $end) {
                    $dStr = date('Y-m-d', $curr);
                    $count = $pSlots[$dStr] ?? 0;
                    // A day is incomplete until all 5 feeding cycle sessions are logged!
                    if ($count < 5) {
                        $pMissed[] = $dStr;
                    }
                    $curr = strtotime('+1 day', $curr);
                }
            }
            $firstMissed = !empty($pMissed) ? $pMissed[0] : null;
            $firstMissedSlots = $firstMissed && isset($pondSlotCounts[$pId][$firstMissed]) ? $pondSlotCounts[$pId][$firstMissed] : 0;
            $pondsMissedInfo[$pId] = [
                'pond_id' => $pId,
                'pond_name' => $p['pond_name'],
                'has_missed_days' => !empty($pMissed),
                'first_missed_date' => $firstMissed,
                'first_missed_slots_logged' => $firstMissedSlots,
                'total_missed_count' => count($pMissed),
                'missed_dates' => array_slice($pMissed, 0, 50),
            ];
        }

        echo json_encode([
            'success' => true,
            'target_date' => $targetDate,
            'ponds_missed_info' => $pondsMissedInfo,
        ]);
        exit;
    }

    $pondStmt = $conn->prepare('SELECT stocking_date, pond_name FROM ponds WHERE id = :p LIMIT 1');
    $pondStmt->execute([':p' => $pondId]);
    $pondInfo = $pondStmt->fetch(PDO::FETCH_ASSOC);
    $stockingDate = $pondInfo['stocking_date'] ?? '2000-01-01';

    $missedDates = [];
    $recSlots = [];
    if ($stockingDate < $targetDate) {
        $recStmt = $conn->prepare('SELECT record_date, COUNT(DISTINCT feeding_time) as slot_count FROM feeding_records WHERE pond_id = :p AND record_date >= :s AND record_date < :t GROUP BY record_date');
        $recStmt->execute([':p' => $pondId, ':s' => $stockingDate, ':t' => $targetDate]);
        $rows = $recStmt ? $recStmt->fetchAll(PDO::FETCH_ASSOC) : [];
        foreach ($rows as $row) {
            $recSlots[$row['record_date']] = (int)$row['slot_count'];
        }

        $curr = strtotime($stockingDate);
        $end = strtotime('-1 day', strtotime($targetDate));
        while ($curr <= $end) {
            $dStr = date('Y-m-d', $curr);
            $count = (int)($recSlots[$dStr] ?? 0);
            if ($count < 5) {
                $missedDates[] = $dStr;
            }
            $curr = strtotime('+1 day', $curr);
        }
    }

    $firstMissed = !empty($missedDates) ? $missedDates[0] : null;
    $firstMissedSlots = $firstMissed && isset($recSlots[$firstMissed]) ? (int)$recSlots[$firstMissed] : 0;

    echo json_encode([
        'success' => true,
        'pond_id' => $pondId,
        'target_date' => $targetDate,
        'stocking_date' => $stockingDate,
        'has_missed_days' => !empty($missedDates),
        'missed_dates' => array_slice($missedDates, 0, 50),
        'total_missed_count' => count($missedDates),
        'first_missed_date' => $firstMissed,
        'first_missed_slots_logged' => $firstMissedSlots,
    ]);
    exit;
}

// GET: Fetch feeding records, optionally filter by pond_id, user_id, recorded_by_name, date, search
$pondFilter = isset($_GET['pond_id']) && $_GET['pond_id'] !== 'all' ? (int)$_GET['pond_id'] : 0;
$userId = isset($_GET['user_id']) ? (int)$_GET['user_id'] : 0;
$recordedByName = isset($_GET['recorded_by_name']) ? trim((string)$_GET['recorded_by_name']) : '';
$dateFilter = isset($_GET['date']) ? trim((string)$_GET['date']) : '';
$searchFilter = isset($_GET['search']) ? trim((string)$_GET['search']) : '';

$query = 'SELECT fr.*, COALESCE(fr.amount_grams, ROUND(fr.amount_kg * 1000, 1)) AS amount_grams, p.pond_name, p.stocking_date FROM feeding_records fr LEFT JOIN ponds p ON fr.pond_id = p.id WHERE 1=1';
$params = [];

if ($pondFilter > 0) {
    $query .= ' AND fr.pond_id = :pond_id';
    $params[':pond_id'] = $pondFilter;
}

if ($userId > 0 && $recordedByName !== '') {
    $query .= ' AND (fr.user_id = :user_id OR LOWER(fr.recorded_by_name) LIKE LOWER(CONCAT("%", :recorded_by_name, "%")))';
    $params[':user_id'] = $userId;
    $params[':recorded_by_name'] = $recordedByName;
} elseif ($userId > 0) {
    $query .= ' AND fr.user_id = :user_id';
    $params[':user_id'] = $userId;
} elseif ($recordedByName !== '') {
    $query .= ' AND LOWER(fr.recorded_by_name) LIKE LOWER(CONCAT("%", :recorded_by_name, "%"))';
    $params[':recorded_by_name'] = $recordedByName;
}

if ($dateFilter !== '') {
    $query .= ' AND fr.record_date = :record_date';
    $params[':record_date'] = $dateFilter;
}

if ($searchFilter !== '') {
    $query .= ' AND (LOWER(p.pond_name) LIKE LOWER(CONCAT("%", :search, "%")) OR LOWER(fr.feed_type) LIKE LOWER(CONCAT("%", :search, "%")) OR LOWER(fr.vitamin_name) LIKE LOWER(CONCAT("%", :search, "%")) OR LOWER(fr.notes) LIKE LOWER(CONCAT("%", :search, "%")) OR LOWER(fr.recorded_by_name) LIKE LOWER(CONCAT("%", :search, "%")))';
    $params[':search'] = $searchFilter;
}

$query .= ' ORDER BY fr.record_date DESC, fr.created_at DESC';
$stmt = $conn->prepare($query);
$stmt->execute($params);

echo json_encode($stmt->fetchAll(PDO::FETCH_ASSOC));

