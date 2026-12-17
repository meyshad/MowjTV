<?php
declare(strict_types=1);
// Build with scripts/build-gem-host.mjs. Never put the generated file in git.
ini_set('display_errors', '0');
header('Cache-Control: private, no-store, max-age=0');
header('X-LiteSpeed-Cache-Control: no-cache');
header('Cross-Origin-Resource-Policy: same-origin');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: no-referrer');

function stopGem(int $code): never {
    http_response_code($code);
    exit;
}
if (!defined('GEM_KEY')) stopGem(404);
function gemMac(string $data): string {
    return hash_hmac('sha256', $data, GEM_KEY);
}
function gemField(array $input, string $key): string {
    return isset($input[$key]) && is_string($input[$key]) ? $input[$key] : '';
}
function throttleGem(string $name, int $max, int $period): void {
    $file = sys_get_temp_dir() . '/mowj-' . gemMac('rate:' . $name);
    $fp = @fopen($file, 'c+');
    if (!$fp || !flock($fp,LOCK_EX)) stopGem(503);
    $info = explode(' ', (string)fgets($fp, 64));
    [$start,$count] = [(int)$info[0], (int)($info[1] ?? 0)];
    if ($start + $period <= time()) [$start,$count] = [time(),0];
    if ($count >= $max) { fclose($fp); stopGem(429); }
    rewind($fp);
    if (!ftruncate($fp,0) || !fwrite($fp,$start.' '.($count+1))) stopGem(503);
    fclose($fp);
}
function signList(string $text, string $slug, string $id, string $device): string {
    $expires = time()+150;
    $lines = preg_split('/\r?\n/',trim($text));
    if (count($lines)>180 || $lines[0] !== '#EXTM3U') throw new RuntimeException('playlist');
    $count = 0;
    foreach ($lines as &$line) {
        if ($line === '' || preg_match('/^#(?:EXTM3U|EXT-X-(?:VERSION|MEDIA-SEQUENCE|TARGETDURATION):\d+|EXTINF:[0-9.]+,|EXT-X-(?:DISCONTINUITY|ENDLIST))$/D',$line)) continue;
        if (!preg_match('/^'.preg_quote($slug,'/').'-(\d{10,16})\.ts$/D',$line,$m)) throw new RuntimeException('unsupported');
        $ts=$m[1];
        $mac=gemMac("media:$device:$id:$ts:$expires");
        $line="gem.php?c=$id&s=$ts&e=$expires&h=$mac&file=live.ts";
        $count++;
    }
    if ($count < 1 || $count>40) throw new RuntimeException('empty');
    return implode("\n",$lines)."\n";
}
function gemSend(string $body,string $type="video/mp2t"): never {
    $size = strlen($body);
    header("Content-Type: ".$type);
    header('Accept-Ranges: bytes');
    if (isset($_SERVER['HTTP_RANGE'])) {
        if (!preg_match('/^bytes=(\d+)-(\d*)$/D',$_SERVER['HTTP_RANGE'],$m) || $m[1] >= $size ||
            ($m[2] !== '' && (int)$m[2] < (int)$m[1])) {
            header("Content-Range: bytes */$size"); stopGem(416);
        }
        $from=(int)$m[1]; $to=$m[2] === '' ? $size-1 : min((int)$m[2],$size-1);
        header("Content-Range: bytes $from-$to/$size");
        http_response_code(206);
        $body=substr($body,$from,$to-$from+1);
    }
    header('Content-Length: '.strlen($body));
    echo $body;
    exit;
}
// Copy full TS responses as they arrive. Keep ranges and playlists buffered.
// If the upstream stalls after headers went out, a short Content-Length
// response makes the player retry instead of splicing two downloads.
function gemForward(string $body, int $size, int &$sent): void {
    $n = strlen($body);
    if ($size <= 0 || $size > 6291456 || $size % 188 || $n > $size ||
        ($n < $size && $n - $sent < 32768)) return;
    if (!$sent) {
        if ($body[0] !== "\x47") throw new RuntimeException('media');
        header('Content-Type: video/mp2t');
        header('Content-Length: '.$size);
        header('Accept-Ranges: bytes');
        header('X-Accel-Buffering: no');
        header('X-Mowj-Stream: progressive');
    }
    echo substr($body,$sent);
    $sent = $n;
    if (ob_get_level()) @ob_flush();
    flush();
}

// Prefer an ordinary, verified HTTPS download on hosts with working routing.
// An unsuccessful connection is remembered briefly so it cannot delay each segment.
function gemFull(array $src, string $suffix): string {
    [$host, $address, $slug] = $src;
    if (!preg_match('/^(?:\.m3u8|-\d{10,16}\.ts)$/D', $suffix)) throw new RuntimeException('path');
    $marker = sys_get_temp_dir().'/mowj-'.gemMac('transport:'.$host);
    $stream = $suffix !== '.m3u8' && !isset($_SERVER['HTTP_RANGE']);
    $sent = 0;
    if (function_exists('curl_init') && (@filemtime($marker) ?: 0) < time()-1800) {
        $limit = $suffix === '.m3u8' ? 32768 : 3145728;
        $out = '';
        $ch = curl_init("https://$host/hls/$slug$suffix");
        curl_setopt_array($ch, [
            CURLOPT_RESOLVE=>["$host:443:$address"], CURLOPT_FOLLOWLOCATION=>false,
            CURLOPT_SSL_VERIFYPEER=>true, CURLOPT_SSL_VERIFYHOST=>2,
            CURLOPT_CONNECTTIMEOUT_MS=>2200, CURLOPT_TIMEOUT_MS=>$stream ? 12000 : 5000, CURLOPT_PROXY=>'',
            CURLOPT_WRITEFUNCTION=>static function ($handle,$chunk) use (&$out,$limit,$stream,&$sent) {
                if (strlen($out)+strlen($chunk) > $limit) return 0;
                $out.=$chunk;
                if ($stream && curl_getinfo($handle,CURLINFO_RESPONSE_CODE) === 200) {
                    gemForward($out,(int)curl_getinfo($handle,CURLINFO_CONTENT_LENGTH_DOWNLOAD),$sent);
                }
                return strlen($chunk);
            }
        ]);
        $ok = curl_exec($ch);
        if ($sent) {
            if (!$ok && !connection_aborted()) @touch($marker);
            exit;
        }
        $status = curl_getinfo($ch,CURLINFO_RESPONSE_CODE);
        if ($status && $status !== 200) throw new RuntimeException('response');
        if ($ok && $status === 200 && $out !== '') {
            if ($suffix !== '.m3u8' && ($out[0] !== "\x47" || strlen($out)%188)) throw new RuntimeException('media');
            return $out;
        }
        @touch($marker);
    }
    if (!$stream) return gemFetch($src,$suffix);
    try {
        $body=gemFetch($src,$suffix,false,static function ($data,$length) use (&$sent) {
            gemForward($data,$length,$sent);
        });
        if ($sent) exit;
        return $body;
    } catch (RuntimeException $error) {
        if (!$sent) throw $error;
        if (!connection_aborted()) @touch(sys_get_temp_dir().'/mowj-'.gemMac('pieces:'.$host));
        exit;
    }
}

function gemRun(): void {
    $https = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
    if (!GEM_TEST && (!$https || !in_array(strtolower($_SERVER['HTTP_HOST'] ?? ''),['m-web.ir','www.m-web.ir'],true))) stopGem(403);
    $method=$_SERVER['REQUEST_METHOD'];
    if (!in_array($method,['GET','HEAD'],true)) stopGem(405);
    if (($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site') stopGem(403);
    $device=substr(gemMac('ip:'.($_SERVER['REMOTE_ADDR'] ?? '')),0,20);
    throttleGem('requests:'.substr($device,0,4),160,60);
    throttleGem('global',1200,60);
    if (isset($_GET['p'])) {
        relayChannel($device,$method);
        return;
    }
    $id=gemField($_GET,'c');
    if (!in_array($id,GEM_IDS,true)) stopGem(404);
    $src=gemSource($id);
    $ts=gemField($_GET,'s');
    if ($ts==='') {
        header('Content-Type: application/vnd.apple.mpegurl');
        if ($method === 'HEAD') return;
        echo signList(gemFull($src,'.m3u8'),$src[2],$id,$device);
        return;
    }
    $until=gemField($_GET,'e');
    if (!preg_match('/^\d{10,16}$/D',$ts) || !preg_match('/^\d{10}$/D',$until) || time()>(int)$until ||
        !hash_equals(gemMac("media:$device:$id:$ts:$until"),gemField($_GET,'h'))) stopGem(403);
    throttleGem('media:'.substr($device,0,4),90,60);
    throttleGem('media-global',540,60);
    if ($method==='HEAD') { header('Content-Type: video/mp2t');return; }
    $mode=sys_get_temp_dir().'/mowj-'.gemMac('pieces:'.$src[0]);
    $split=(@filemtime($mode) ?: 0)>time()-3600;
    if (!$split) {
        try { gemSend(gemFull($src,"-$ts.ts")); }
        catch (RuntimeException $e) {
            if (!in_array($e->getMessage(),['stalled','truncated','timeout'],true)) throw $e;
            @touch($mode);
        }
    }
    if (isset($_SERVER['HTTP_RANGE'])) gemSend(gemFetch($src,"-$ts.ts",true));
    $sent=0;
    try {
        $body=gemFetch($src,"-$ts.ts",true,static function ($data,$length) use (&$sent) {
            gemForward($data,$length,$sent);
        });
        if (!$sent) gemSend($body);
    } catch (Throwable $error) {
        if (!$sent) throw $error;
    }
}
try { gemRun(); }
catch (Throwable $e) {
    error_log('Mowj GEM transport '.get_class($e).' at line '.$e->getLine());
    stopGem(502);
}
