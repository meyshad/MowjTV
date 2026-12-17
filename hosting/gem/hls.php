<?php
declare(strict_types=1);

// Roots come only from the release catalog. Children are signed by the relay
// when parsing a playlist and must stay on the feed's approved origin.
function relayOrigin(string $url): string {
    if (strlen($url)>3000 || preg_match('/[\x00-\x20\x7f\\\\#]/',$url) ||
        !preg_match('~^https://([a-z0-9.-]+)(?::([0-9]{1,5}))?/~i',$url,$m) ||
        !filter_var($m[1],FILTER_VALIDATE_DOMAIN,FILTER_FLAG_HOSTNAME) ||
        (int)($m[2] ?? 443)<1 || (int)($m[2] ?? 443)>65535) throw new RuntimeException('origin');
    return strtolower(rtrim($m[0],'/'));
}
function relayResolve(string $root,string $base,string $child): string {
    $origin=relayOrigin($base);
    $path=parse_url($base,PHP_URL_PATH);
    if (str_starts_with($child,'//')) $child='https:'.$child;
    elseif (str_starts_with($child,'/')) $child=$origin.$child;
    elseif (str_starts_with($child,'?')) $child=$origin.$path.$child;
    elseif (!preg_match('~^[a-z][a-z0-9+.-]*:~i',$child)) $child=$origin.substr($path,0,strrpos($path,'/')+1).$child;
    $allowed=relayOrigin($root);
    $dest=relayOrigin($child);
    static $cdns=[
        'https://jmp2.uk'=>['https://ipv4.pluto.tv','https://siloh-ns1.plutotv.net'],
        'https://freem3u.xyz'=>['https://fo-hlc.tv360.vn'],
        'https://live77cdn2.antenaplay.ro'=>['https://livebalancer02.antenaplay.ro','https://live03balancercf.antenaplay.ro'],
        'https://stream-us-east-1.getpublica.com'=>['https://stream.ads.ottera.tv'],
        'https://r.il.cdn-redge.media'=>['https://n-121-11.il.cdn-redge.media'],
        'https://e75fc053c0d2406fb74cdd71d77e1a7f.mediatailor.us-east-1.amazonaws.com'=>['https://563f72af.wurl.com'],
        'https://playlist.fasttvcdn.com'=>['https://aigfstsymm.fdc.ercdn.net'],
    ];
    if ($allowed!==$dest && !in_array($dest,$cdns[$allowed] ?? [],true)) throw new RuntimeException('unapproved CDN');
    return $child;
}
// Live HLS polls the same origin every few seconds. Reuse a verified
// address briefly and keep the TLS hostname check for each request.
function relayAddress(string $host): string {
    $file=sys_get_temp_dir().'/mowj-'.gemMac('dns:'.$host);
    $record=@file_get_contents($file,false,null,0,128);
    if ($record) {
        [$until,$ip,$mac]=array_pad(explode(' ',$record,3),3,'');
        if ((int)$until>time() && hash_equals(gemMac("dns-result:$host:$until:$ip"),$mac)) return $ip;
    }
    $ip=gethostbyname($host);
    if (!filter_var($ip,FILTER_VALIDATE_IP,FILTER_FLAG_IPV4|FILTER_FLAG_GLOBAL_RANGE) ||
            str_starts_with($ip,'192.0.0.') || str_starts_with($ip,'198.18.') ||
            (int)explode('.',$ip)[0]>=224 || $ip===($_SERVER['SERVER_ADDR'] ?? '')) throw new RuntimeException('address');
    $until=time()+120;
    @file_put_contents($file,"$until $ip ".gemMac("dns-result:$host:$until:$ip"),LOCK_EX);
    return $ip;
}
function relayGet(string $root,string &$url,bool $playlist): string {
    $max=$playlist ? 262144 : 6291456;
    for ($i=0;$i<3;$i++) {
        $url=relayResolve($root,$root,$url);
        $host=strtolower(parse_url($url,PHP_URL_HOST));
        $port=parse_url($url,PHP_URL_PORT) ?? 443;
        $ip=relayAddress($host);
        $ch=curl_init($url);
        $data='';
        $sent=0;
        $stream=!$playlist && !isset($_SERVER['HTTP_RANGE']);
        curl_setopt_array($ch,[
            CURLOPT_RESOLVE=>["$host:$port:$ip"],CURLOPT_PROXY=>'',CURLOPT_FOLLOWLOCATION=>false,
            CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,
            CURLOPT_CONNECTTIMEOUT_MS=>3000,CURLOPT_TIMEOUT_MS=>$playlist ? 6000 : 22000,
            CURLOPT_ENCODING=>$stream ? 'identity' : '',
            CURLOPT_WRITEFUNCTION=>static function($ch,$bytes) use (&$data,$max,$stream,&$sent) {
                if (strlen($data)+strlen($bytes)>$max || connection_aborted()) return 0;
                $data.=$bytes;
                if ($stream && strlen($data)>=376 && $data[0]==="\x47" && $data[188]==="\x47" &&
                    curl_getinfo($ch,CURLINFO_RESPONSE_CODE)===200) {
                    gemForward($data,(int)curl_getinfo($ch,CURLINFO_CONTENT_LENGTH_DOWNLOAD),$sent);
                }
                return strlen($bytes);
            }
        ]);
        $ok=curl_exec($ch);
        if ($sent) exit;
        if (!$ok) throw new RuntimeException('fetch');
        $code=curl_getinfo($ch,CURLINFO_RESPONSE_CODE);
        if (in_array($code,[301,302,303,307,308],true)) {
            $to=curl_getinfo($ch,CURLINFO_REDIRECT_URL);
            if (!$to) throw new RuntimeException('redirect');
            $url=relayResolve($root,$url,$to);
            continue;
        }
        if ($code!==200 || $data==='') throw new RuntimeException('response');
        return $data;
    }
    throw new RuntimeException('too many redirects');
}
function relayList(string $data,string $key,string $root,string $base,string $device,int $depth): string {
    $lines=preg_split('/\r\n|\r|\n/',trim($data));
    if (count($lines)>3000 || $lines[0]!=='#EXTM3U') throw new RuntimeException('invalid HLS');
    $sign=static function(string $ref,bool $list) use ($key,$root,$base,$device,$depth) {
        $target=relayResolve($root,$base,$ref);
        $u=rtrim(strtr(base64_encode($target),'+/','-_'),'=');
        $d=$list ? $depth+1 : 0;
        if ($d>3) throw new RuntimeException('depth');
        $e=time()+($list ? 21600 : 240);
        $sig=gemMac("hls:$device:$key:$u:$d:$e");
        return "gem.php?p=".rawurlencode($key)."&u=$u&d=$d&e=$e&h=$sig&file=".($list?'live.m3u8':'media.ts');
    };
    $variant=false;
    $count=0;
    foreach ($lines as &$line) {
        $line=trim($line);
        if ($line==='') continue;
        if ($line[0]!=='#') {
            $line=$sign($line,$variant);
            $variant=false;
            $count++;
            continue;
        }
        if (str_starts_with($line,'#EXT-X-STREAM-INF:')) $variant=true;
        if (str_starts_with($line,'#EXT-X-KEY:METHOD=NONE')) { $line=''; continue; }
        if (preg_match('/^#EXT-X-(?:KEY|SESSION-KEY|CONTENT-STEERING|DEFINE):/i',$line)) throw new RuntimeException('unsupported');
        if (stripos($line,'URI=')!==false) {
            if (!preg_match('/^#EXT-X-(MEDIA|I-FRAME-STREAM-INF|MAP|PART|PRELOAD-HINT|RENDITION-REPORT):/',$line,$tag)) {
                $line='';
                continue;
            }
            $list=in_array($tag[1],['MEDIA','I-FRAME-STREAM-INF','RENDITION-REPORT'],true);
            $line=preg_replace_callback('/\bURI="([^"]+)"/',static fn($m)=>'URI="'.$sign($m[1],$list).'"',$line,-1,$n);
            if ($n!==1 || substr_count(strtoupper($line),'URI=')!==1) throw new RuntimeException('URI attribute');
        }
    }
    if (!$count) throw new RuntimeException('empty playlist');
    return implode("\n",$lines)."\n";
}
function relayLookup(string $key): ?string {
    if (!preg_match('/^(?:[a-f0-9]{16}|[\w.+-]{1,80}@[\w.+-]{1,80}(?:~1)?)$/D',$key)) return null;
    $part=hash('sha256',$key)[0];
    $map=require __DIR__.'/relay-data/'.$part.'.php';
    return $map[$key] ?? null;
}
function relayChannel(string $device,string $method): void {
    $key=gemField($_GET,'p');
    $root=$url=relayLookup($key);
    if (!$root) stopGem(404);
    $depth=1;
    if (isset($_GET['u'])) {
        $u=gemField($_GET,'u');
        $d=gemField($_GET,'d');
        $e=gemField($_GET,'e');
        if (!preg_match('/^[a-zA-Z0-9_-]{1,4000}$/D',$u) || !preg_match('/^[0-3]$/D',$d) ||
            !preg_match('/^\d{10}$/D',$e) || time()>(int)$e ||
            !hash_equals(gemMac("hls:$device:$key:$u:$d:$e"),gemField($_GET,'h'))) stopGem(403);
        $url=base64_decode(strtr($u,'-_','+/'),true);
        $depth=(int)$d;
    }
    if (!$depth) {
        throttleGem('media:'.substr($device,0,4),90,60);
        throttleGem('media-global',540,60);
    }
    if ($method==='HEAD') {
        header('Content-Type: '.($depth?'application/vnd.apple.mpegurl':'video/mp2t'));
        return;
    }
    $data=relayGet($root,$url,$depth>0);
    if ($depth) {
        $body=relayList($data,$key,$root,$url,$device,$depth);
        header('Content-Type: application/vnd.apple.mpegurl');
        echo $body;
        return;
    }
    $mp4=in_array(substr($data,4,4),['styp','ftyp','moof','sidx','emsg'],true);
    if (!$mp4 && !(strlen($data)>=376 && $data[0]==="\x47" && $data[188]==="\x47") &&
        !str_starts_with($data,"ID3") && !str_starts_with($data,"\xff\xf1") && !str_starts_with($data,"\xff\xf9"))
        throw new RuntimeException('not media');
    gemSend($data,$mp4?'video/mp4':'video/mp2t');
}
