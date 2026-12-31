# Deploy utáni ellenőrzés: hurl --test --variable url=https://mcplist.hu tests/live.hurl
GET {{url}}/
HTTP 200
[Asserts]
header "Content-Security-Policy" contains "default-src 'self'"
header "Content-Security-Policy" contains "https://static.cloudflareinsights.com"
xpath "count(//ul[@class='list']/li)" > 0

GET {{url}}/meres/
HTTP 200
[Asserts]
body contains "MCPListHU-Bot"

GET {{url}}/info/kzf.hu/
HTTP 200
[Asserts]
body contains "saját terméke"

GET {{url}}/sitemap-index.xml
HTTP 200

GET {{url}}/nincs-ilyen
HTTP 404

GET {{url}}/bekuldes/
HTTP 200

# A Function él: hibás címre issue nyitása nélkül válaszol, idegen oldalról érkező kérést elutasít.
POST {{url}}/bekuldes
[FormParams]
oldal: nem cím
HTTP 303
[Asserts]
header "Location" endsWith "/bekuldes#hibas-cim"

POST {{url}}/bekuldes
Origin: https://evil.example
[FormParams]
oldal: pelda.hu
HTTP 403

POST {{url}}/mcp
{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_mcp_server","arguments":{"host":"kzf.hu"}}}
HTTP 200
[Asserts]
jsonpath "$.result.content[0].text" contains "https://mcp.kzf.hu"
