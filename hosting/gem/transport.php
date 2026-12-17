<?php
declare(strict_types=1);

// Fixed endpoints only. No user-controlled hosts, paths, redirects or headers.
function gemSource(string $id): array {
    if (!in_array($id, GEM_IDS, true)) throw new InvalidArgumentException('channel');
    return $id === 'gemsports2'
        ? ['mxstr.abntv.live', '176.97.124.56', 'hhraxV8Rtq9YXIbd']
        : ['ib.abntv.live', '51.158.147.120', $id];
}

// The two private origins currently serve a valid default certificate. Pin
// the public address and still verify the complete chain and intended name.
function gemRequest(array $src, string $suffix, ?array $range = null): array {
    [$host, $address, $slug] = $src;
    if (!preg_match('/^(?:\.m3u8|-\d{10,16}\.ts)$/D', $suffix)) throw new RuntimeException('path');
    $ctx = stream_context_create(['ssl'=>[
        'peer_name'=>$host, 'verify_peer'=>true, 'verify_peer_name'=>true,
        'SNI_enabled'=>false, 'allow_self_signed'=>false, 'disable_compression'=>true
    ]]);
    $sock = @stream_socket_client("tcp://$address:443", $error, $reason, 3,
        STREAM_CLIENT_CONNECT | STREAM_CLIENT_ASYNC_CONNECT, $ctx);
    if (!$sock) throw new RuntimeException('connect');
    stream_set_blocking($sock, false);
    $query = "GET /hls/$slug$suffix HTTP/1.1\r\nHost: $host\r\nConnection: close\r\n";
    if ($range) $query .= "Range: bytes=$range[0]-$range[1]\r\n";
    return ['socket'=>$sock,'stage'=>0,'request'=>$query."\r\n",'data'=>'','range'=>$range,
        'end'=>microtime(true)+4, 'length'=>null, 'size'=>null];
}

function gemRead(array &$r, int $limit): bool {
    $sock = $r['socket'];
    if ($r['stage'] === 0) {
        $ok = @stream_socket_enable_crypto($sock, true, STREAM_CRYPTO_METHOD_TLS_CLIENT);
        if ($ok === false) throw new RuntimeException('tls');
        if (!$ok) return false;
        $r['stage'] = 1;
    }
    if ($r['stage'] === 1) {
        $n = @fwrite($sock, $r['request']);
        if (!$n) throw new RuntimeException('send');
        $r['request'] = substr($r['request'], $n);
        if ($r['request'] !== '') return false;
        $r['stage'] = 2;
    }
    $bytes = @fread($sock, 65536);
    if ($bytes === false || ($bytes === '' && feof($sock))) throw new RuntimeException('truncated');
    $r['data'] .= $bytes;
    if ($r['length'] === null) {
        $sep = strpos($r['data'], "\r\n\r\n");
        if ($sep === false) {
            if (strlen($r['data']) > 8192) throw new RuntimeException('headers');
            return false;
        }
        $header = substr($r['data'],0,$sep);
        $r['data'] = substr($r['data'],$sep+4);
        if (!preg_match('/^HTTP\/1\.[01] (\d{3}) /', $header, $status) ||
            (int)$status[1] !== ($r['range'] ? 206 : 200) ||
            !preg_match('/^Content-Length:\s*(\d+)\s*$/im', $header, $len) ||
            preg_match('/^Transfer-Encoding:/im',$header)) throw new RuntimeException('response');
        $r['length'] = (int)$len[1];
        if ($r['length'] < 1 || $r['length'] > $limit) throw new RuntimeException('length');
        if ($r['range']) {
            if (!preg_match('/^Content-Range:\s*bytes (\d+)-(\d+)\/(\d+)\s*$/im',$header,$m)) throw new RuntimeException('range');
            $r['size'] = (int)$m[3];
            if ($r['size'] > 3145728 || $r['size'] % 188 || (int)$m[1] !== $r['range'][0] ||
                (int)$m[2] !== min($r['range'][1], $r['size']-1) ||
                $r['length'] !== $m[2]-$m[1]+1) throw new RuntimeException('offset');
        }
    }
    if (strlen($r['data']) > $r['length']) throw new RuntimeException('overflow');
    return strlen($r['data']) === $r['length'];
}

// Keep one request per segment on unrestricted hosts. The optional range
// transport is for links where full downloads consistently stall.
function gemFetch(array $src, string $suffix, bool $pieces = false, ?callable $forward = null): string {
    $isList = $suffix === '.m3u8';
    $step = 15040;
    $sockets = $results = $retries = [];
    $total = null;
    $ordered = '';
    $next = $step;
    $deadline = microtime(true) + ($pieces ? 19 : 9);
    try {
        $sockets[0] = gemRequest($src,$suffix,$pieces ? [0,$step-1] : null);
        while ($sockets) {
            if (microtime(true) > $deadline || connection_aborted()) throw new RuntimeException('timeout');
            $read = $write = [];
            foreach ($sockets as $r) {
                $read[] = $r['socket'];
                if ($r['stage'] === 1 || ($r['stage'] === 0 && empty($r['handshake']))) $write[] = $r['socket'];
            }
            $except = null;
            if (@stream_select($read,$write,$except,0,100000) === false) throw new RuntimeException('socket');
            foreach (array_keys($sockets) as $i) {
                $r = &$sockets[$i];
                try {
                    if ($r['end'] < microtime(true)) throw new RuntimeException('stalled');
                    if (!in_array($r['socket'],$read,true) && !in_array($r['socket'],$write,true) &&
                        !stream_get_meta_data($r['socket'])['unread_bytes']) continue;
                    $r['handshake'] = true;
                    $complete = gemRead($r, $isList ? 32768 : ($pieces ? $step : 3145728));
                    if ($forward && !$pieces && $r['length'] !== null) $forward($r['data'],$r['length']);
                    if (!$complete) continue;
                    if (!$isList && ($r['data'][0] !== "\x47" || strlen($r['data'])%188)) throw new RuntimeException('media');
                    if ($pieces && $total !== null && $total !== $r['size']) throw new RuntimeException('changed');
                    $total = $r['size'];
                    $results[$i] = $r['data'];
                    // Parallel ranges may finish out of order. Forward only
                    // the contiguous prefix, never skip over a missing piece.
                    if ($pieces && $forward && $i === strlen($ordered)) {
                        while (isset($results[strlen($ordered)])) {
                            $offset = strlen($ordered);
                            $ordered .= $results[$offset];
                            unset($results[$offset]);
                        }
                        $forward($ordered,$total);
                    }
                    fclose($r['socket']);
                    unset($sockets[$i]);
                } catch (RuntimeException $error) {
                    if (!$pieces || isset($retries[$i]) || !in_array($error->getMessage(), ['stalled','truncated','send','tls'], true)) throw $error;
                    $retries[$i] = true;
                    fclose($r['socket']);
                    $sockets[$i] = gemRequest($src,$suffix,[$i,$i+$step-1]);
                } finally { unset($r); }
            }
            while ($pieces && $next < $total && count($sockets) < 12) {
                $sockets[$next] = gemRequest($src,$suffix,[$next,$next+$step-1]);
                $next += $step;
            }
        }
        ksort($results);
        $body = $ordered.implode('', $results);
        if ($pieces && strlen($body) !== $total) throw new RuntimeException('incomplete');
        return $body;
    } finally {
        foreach ($sockets as $open) if (is_resource($open['socket'])) fclose($open['socket']);
    }
}
