# Servidor local para ver o site e testar o servidor opcional sem instalar nada.
#   .\SITE\tools\serve.ps1               http://localhost:8787/               (o site, igual ao publicado)
#                                        http://localhost:8787/backend/test/  (testes do servidor)
#                                        http://localhost:8787/backend/test/painel.html  (painel do administrador)
# O banco dos testes é o SQLite que vem com o Windows (winsqlite3.dll), na memória.
param([int]$Port = 8787)
$ErrorActionPreference = "Stop"
$site = Split-Path $PSScriptRoot
$public = [IO.Path]::GetFullPath((Join-Path $site "public"))
$backend = [IO.Path]::GetFullPath((Join-Path $site "backend"))
$migrations = Join-Path $backend "migrations"
$utf8 = New-Object Text.UTF8Encoding($false)

Add-Type -ReferencedAssemblies System.Web.Extensions -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;

public static class SqlBridge
{
    const string Lib = "winsqlite3.dll";
    [DllImport(Lib)] static extern int sqlite3_open(byte[] file, out IntPtr db);
    [DllImport(Lib)] static extern int sqlite3_close(IntPtr db);
    [DllImport(Lib)] static extern int sqlite3_prepare_v2(IntPtr db, byte[] sql, int bytes, out IntPtr stmt, out IntPtr tail);
    [DllImport(Lib)] static extern int sqlite3_step(IntPtr stmt);
    [DllImport(Lib)] static extern int sqlite3_finalize(IntPtr stmt);
    [DllImport(Lib)] static extern int sqlite3_exec(IntPtr db, byte[] sql, IntPtr callback, IntPtr arg, IntPtr error);
    [DllImport(Lib)] static extern int sqlite3_changes(IntPtr db);
    [DllImport(Lib)] static extern IntPtr sqlite3_errmsg(IntPtr db);
    [DllImport(Lib)] static extern int sqlite3_column_count(IntPtr stmt);
    [DllImport(Lib)] static extern IntPtr sqlite3_column_name(IntPtr stmt, int i);
    [DllImport(Lib)] static extern int sqlite3_column_type(IntPtr stmt, int i);
    [DllImport(Lib)] static extern long sqlite3_column_int64(IntPtr stmt, int i);
    [DllImport(Lib)] static extern double sqlite3_column_double(IntPtr stmt, int i);
    [DllImport(Lib)] static extern IntPtr sqlite3_column_text(IntPtr stmt, int i);
    [DllImport(Lib)] static extern int sqlite3_column_bytes(IntPtr stmt, int i);
    [DllImport(Lib)] static extern int sqlite3_bind_parameter_count(IntPtr stmt);
    [DllImport(Lib)] static extern int sqlite3_bind_null(IntPtr stmt, int i);
    [DllImport(Lib)] static extern int sqlite3_bind_int64(IntPtr stmt, int i, long value);
    [DllImport(Lib)] static extern int sqlite3_bind_double(IntPtr stmt, int i, double value);
    [DllImport(Lib)] static extern int sqlite3_bind_text(IntPtr stmt, int i, byte[] text, int bytes, IntPtr destructor);

    static readonly Dictionary<string, IntPtr> databases = new Dictionary<string, IntPtr>();

    static byte[] Z(string s) { return Encoding.UTF8.GetBytes(s + "\0"); }
    static string Text(IntPtr p, int length) { var b = new byte[length]; if (length > 0) Marshal.Copy(p, b, 0, length); return Encoding.UTF8.GetString(b); }
    static string CString(IntPtr p) { int n = 0; while (Marshal.ReadByte(p, n) != 0) n++; return Text(p, n); }
    static Exception Fail(IntPtr db) { return new Exception(CString(sqlite3_errmsg(db))); }
    static void Exec(IntPtr db, string sql) { if (sqlite3_exec(db, Z(sql), IntPtr.Zero, IntPtr.Zero, IntPtr.Zero) != 0) throw Fail(db); }

    static Dictionary<string, object> Query(IntPtr db, string sql, object[] args)
    {
        IntPtr stmt, tail;
        if (sqlite3_prepare_v2(db, Z(sql), -1, out stmt, out tail) != 0) throw Fail(db);
        try
        {
            int count = sqlite3_bind_parameter_count(stmt);
            for (int i = 1; i <= count; i++)
            {
                object v = args != null && i <= args.Length ? args[i - 1] : null;
                int code;
                if (v == null) code = sqlite3_bind_null(stmt, i);
                else if (v is string) { var b = Z((string)v); code = sqlite3_bind_text(stmt, i, b, b.Length - 1, new IntPtr(-1)); }
                else if (v is bool) code = sqlite3_bind_int64(stmt, i, (bool)v ? 1 : 0);
                else
                {
                    double d = Convert.ToDouble(v);
                    code = d == Math.Floor(d) && Math.Abs(d) < 9e15 ? sqlite3_bind_int64(stmt, i, (long)d) : sqlite3_bind_double(stmt, i, d);
                }
                if (code != 0) throw Fail(db);
            }
            var rows = new List<object>();
            while (true)
            {
                int step = sqlite3_step(stmt);
                if (step == 101) break;              // SQLITE_DONE
                if (step != 100) throw Fail(db);     // SQLITE_ROW
                var row = new Dictionary<string, object>();
                int columns = sqlite3_column_count(stmt);
                for (int c = 0; c < columns; c++)
                {
                    string name = CString(sqlite3_column_name(stmt, c));
                    int type = sqlite3_column_type(stmt, c);
                    if (type == 1) row[name] = sqlite3_column_int64(stmt, c);
                    else if (type == 2) row[name] = sqlite3_column_double(stmt, c);
                    else if (type == 5) row[name] = null;
                    else { IntPtr p = sqlite3_column_text(stmt, c); row[name] = Text(p, sqlite3_column_bytes(stmt, c)); }
                }
                rows.Add(row);
            }
            var result = new Dictionary<string, object>();
            result["rows"] = rows;
            result["changes"] = sqlite3_changes(db);
            return result;
        }
        finally { sqlite3_finalize(stmt); }
    }

    public static string Handle(string body, string migrations)
    {
        var json = new JavaScriptSerializer();
        json.MaxJsonLength = 50000000;
        try
        {
            var request = (Dictionary<string, object>)json.DeserializeObject(body);
            string name = (string)request["db"], op = (string)request["op"];
            IntPtr db;
            if (op == "reset")
            {
                if (databases.TryGetValue(name, out db)) sqlite3_close(db);
                if (sqlite3_open(Z(":memory:"), out db) != 0) throw new Exception("o banco de teste nao abriu");
                databases[name] = db;
                Exec(db, "PRAGMA foreign_keys = ON");
                bool seed = request.ContainsKey("seed") && (bool)request["seed"];
                var files = Directory.GetFiles(migrations, "*.sql");
                Array.Sort(files, StringComparer.Ordinal);
                foreach (var file in files)
                    if (seed || Path.GetFileName(file).StartsWith("0001")) Exec(db, File.ReadAllText(file, Encoding.UTF8));
                return "{\"rows\":[],\"changes\":0}";
            }
            if (!databases.TryGetValue(name, out db)) throw new Exception("banco de teste nao iniciado");
            if (op == "query") return json.Serialize(Query(db, (string)request["sql"], (object[])request["args"]));
            if (op == "batch")
            {
                Exec(db, "BEGIN");
                try
                {
                    var results = new List<object>();
                    foreach (Dictionary<string, object> s in (object[])request["statements"])
                        results.Add(Query(db, (string)s["sql"], (object[])s["args"]));
                    Exec(db, "COMMIT");
                    var done = new Dictionary<string, object>();
                    done["results"] = results;
                    return json.Serialize(done);
                }
                catch { Exec(db, "ROLLBACK"); throw; }
            }
            throw new Exception("operacao desconhecida");
        }
        catch (Exception error)
        {
            var reply = new Dictionary<string, object>();
            reply["error"] = error.Message;
            return json.Serialize(reply);
        }
    }
}
'@

$types = @{
    ".html" = "text/html; charset=utf-8"; ".js" = "text/javascript; charset=utf-8"; ".mjs" = "text/javascript; charset=utf-8"
    ".css" = "text/css; charset=utf-8"; ".json" = "application/json; charset=utf-8"; ".svg" = "image/svg+xml"
    ".png" = "image/png"; ".jpg" = "image/jpeg"; ".mp4" = "video/mp4"; ".txt" = "text/plain; charset=utf-8"
}

function Send-Bytes($response, $status, $type, [byte[]]$bytes) {
    $response.StatusCode = $status
    $response.ContentType = $type
    $response.ContentLength64 = $bytes.Length
    if ($request.HttpMethod -ne "HEAD") { $response.OutputStream.Write($bytes, 0, $bytes.Length) }
}

$listener = New-Object Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")          # só este computador
$listener.Start()
Write-Host "Site em http://localhost:$Port/  (Ctrl+C para parar)"
try {
    while ($listener.IsListening) {
        $waiting = $listener.GetContextAsync()
        while (-not $waiting.AsyncWaitHandle.WaitOne(500)) { }
        $context = $waiting.Result
        $request = $context.Request
        $response = $context.Response
        try {
            $response.Headers.Add("Cache-Control", "no-store")
            $response.Headers.Add("X-Content-Type-Options", "nosniff")
            $path = [Uri]::UnescapeDataString($request.Url.AbsolutePath)
            if (-not $request.IsLocal -or $request.Url.Host -ne "localhost") {
                Send-Bytes $response 403 "text/plain" $utf8.GetBytes("proibido"); continue
            }
            if ($path -eq "/__sql") {
                # o cabeçalho próprio impede que uma página de outro site use o banco de teste
                if ($request.HttpMethod -ne "POST" -or $request.Headers["X-Bridge"] -ne "brasaferro") {
                    Send-Bytes $response 403 "text/plain" $utf8.GetBytes("proibido"); continue
                }
                $body = (New-Object IO.StreamReader($request.InputStream, $utf8)).ReadToEnd()
                Send-Bytes $response 200 "application/json; charset=utf-8" $utf8.GetBytes([SqlBridge]::Handle($body, $migrations))
                continue
            }
            if ($path -like "/backend/src/*" -or $path -like "/backend/test/*") { $base = $backend; $relative = $path.Substring(9) }
            else { $base = $public; $relative = $path.TrimStart("/") }
            if ($relative -eq "" -or $relative.EndsWith("/")) { $relative += "index.html" }
            $file = [IO.Path]::GetFullPath((Join-Path $base $relative))
            if (-not $file.StartsWith($base + [IO.Path]::DirectorySeparatorChar)) {
                Send-Bytes $response 403 "text/plain" $utf8.GetBytes("proibido"); continue
            }
            if (-not (Test-Path $file -PathType Leaf) -and (Test-Path "$file.html" -PathType Leaf)) { $file = "$file.html" }
            if (-not (Test-Path $file -PathType Leaf)) {
                Send-Bytes $response 404 "text/html; charset=utf-8" ([IO.File]::ReadAllBytes((Join-Path $public "404.html"))); continue
            }
            $bytes = [IO.File]::ReadAllBytes($file)
            $type = $types[[IO.Path]::GetExtension($file).ToLower()]
            if (-not $type) { $type = "application/octet-stream" }
            $response.Headers.Add("Accept-Ranges", "bytes")
            if ($request.Headers["Range"] -match '^bytes=(\d+)-(\d*)$') {          # para avançar os vídeos
                $from = [long]$Matches[1]
                $to = $bytes.Length - 1
                if ($Matches[2]) { $to = [Math]::Min([long]$Matches[2], $to) }
                $part = New-Object byte[] ($to - $from + 1)
                [Array]::Copy($bytes, $from, $part, 0, $part.Length)
                $response.Headers.Add("Content-Range", "bytes $from-$to/$($bytes.Length)")
                Send-Bytes $response 206 $type $part
            }
            else { Send-Bytes $response 200 $type $bytes }
        }
        catch { Write-Host "erro em ${path}: $($_.Exception.Message)" }
        finally { try { $response.Close() } catch { } }
    }
}
finally { $listener.Stop() }
