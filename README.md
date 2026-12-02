# DebridFlow 1.2 | TorBox

Addon Stremio privato e monoutente per i contenuti che si è autorizzati a riprodurre nella propria libreria TorBox. Integra anche Internet Archive, Wikimedia Commons e un catalogo privato di video autorizzati. Non aggiunge automaticamente download a TorBox: gli archivi aperti sono riprodotti direttamente, mentre TorBox gestisce i propri file pronti. Metadati Cinemeta per riconciliazione IMDb, film e serie. Lingua e risoluzione sono inferite dal nome del file, non dall'analisi delle tracce audio/video.

## Avvio locale (Node.js 22+)

1. Estrarre lo ZIP e aprire il terminale nella cartella `DebridFlow-1.2`.
2. Copiare `.env.example` in `.env` (`cp .env.example .env` su macOS/Linux; `Copy-Item .env.example .env` in PowerShell).
3. Generare il segreto privato: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
4. Aprire `.env` con un editor. Inserire il segreto in `ADDON_SECRET` e la propria chiave API TorBox in `TORBOX_API_KEY` (dal pannello Settings del proprio account). Non condividere il file, la chiave o il segreto.
5. Eseguire `npm test` e `npm start`. Non occorre installare dipendenze.
6. Verificare `http://127.0.0.1:7000/health` nel browser. Su Stremio desktop, incollare `http://127.0.0.1:7000/SEGRETO/manifest.json` nel campo per installare un addon tramite URL (se il client accetta HTTP localhost). Sostituire SEGRETO con il proprio valore, senza parentesi. Per dispositivi diversi e client che richiedono HTTPS usare l'installazione remota.

## Hosting HTTPS

Il progetto comprende un Dockerfile per un host Node/Docker. Impostare sul server le quattro variabili di `.env` (non caricare il file nel repository). `PUBLIC_BASE_URL` deve essere l'origine HTTPS pubblica, senza percorso; ad esempio `https://addon.example.com` (esempio non attivo). `PORT=7000` o porta richiesta dall'host. Usare un reverse proxy HTTPS, limitare accessi e richieste e disattivare/redigere i log degli URL privati. Il container usa la porta 7000 e non incorpora credenziali. Il manifest privato è `https://DOMINIO/SEGRETO/manifest.json`. Condividere questo indirizzo equivale a concedere accesso al proprio addon: non pubblicarlo. Rotazione del segreto: reinstallare l'addon. Se necessario, ruotare anche la chiave TorBox. L'addon non è stato pubblicato su alcun hosting.

## Funzionamento

- API TorBox `mylist` per torrent, Usenet e web download (se supportati dall'account); eventuali errori di un modulo non bloccano gli altri.
- Soltanto video completati/presenti; risoluzione minima 720p, solo audio italiano (eccezione anime con audio originale e SUB ITA se non esiste una versione italiana idonea); risoluzione decrescente, cache a parità di risoluzione.
- Cache in memoria, 60 secondi predefiniti; cache e metadati remoti possono essere non aggiornati.
- Rimozione duplicati tramite MD5 se disponibile, altrimenti nome normalizzato e dimensione; metodo euristico, non prova di identità.
- Generazione del link CDN solo all'avvio mediante `requestdl` e redirect HTTP 307. La chiave TorBox rimane sul server. L'IP pubblico del server può influire sulla scelta CDN. Nessuna transcodifica: compatibilità audio/video dipendente dal client.
- Cinemeta riceve gli ID IMDb richiesti per ottenere titolo e anno. La libreria viene interrogata lato server, nessun servizio esterno riceve il suo elenco.

## Alias italiani e corrispondenze esatte

Copiare `library.example.json` in `library.json` (ignorato da Git). Modificare manualmente gli alias e le corrispondenze se un titolo italiano non viene trovato. Esempio con valori fittizi:

```json
{
  "aliases": {"tt1234567": ["Titolo italiano"]},
  "items": {
    "tt1234567": [{"kind":"torrents","itemId":123,"fileId":0}],
    "tt7654321:1:2": [{"kind":"usenet","itemId":456,"fileId":2}]
  }
}
```

Valori `kind`: `torrents`, `usenet`, `webdl`. Usare ID effettivi della propria libreria (ID download e ID file restituiti da TorBox). Se si imposta `items` per un ID, viene usata esclusivamente la mappatura indicata. Riavviare dopo modifiche. Con Docker montare il file in sola lettura in `/app/library.json`.

## Stato delle verifiche e limiti

I test automatici simulano API TorBox, metadati e client HTTP. Non è stato eseguito un test reale con un account TorBox, Stremio o un server HTTPS pubblico. La ricerca esterna è disponibile per film con titolo e anno corrispondenti e licenza esplicita; per serie si usano la libreria TorBox o le corrispondenze autorizzate per episodio. Le API esterne sono testate con risposte simulate, non live. La corrispondenza automatica richiede IMDb nel nome oppure titolo e anno per film, titolo e numero di episodio per serie; può fallire su titoli localizzati, omonimie, nomi atipici ed episodi multipli. I file non riconosciuti possono essere mappati manualmente. Non c'è ancora un'interfaccia di configurazione web o supporto multiutente.

## Documentazione tecnica

- https://api-docs.torbox.app/docs/torrents
- https://api-docs.torbox.app/docs/usenet
- https://api-docs.torbox.app/docs/web-downloads
- https://stremio.github.io/stremio-addon-sdk/protocol.html
- https://stremio.github.io/stremio-addon-sdk/api/responses/stream.html

## Fonti esterne (1.1)

- Internet Archive: ricerca film per titolo esatto e anno, verifica `licenseurl`, esclude file privati e trailer riconoscibili. API pubblica; le licenze sono dichiarazioni del catalogo, non una certificazione indipendente. Verificare i diritti e le restrizioni territoriali prima dell'uso.
- Wikimedia Commons: ricerca video per titolo e anno presenti nel nome, richiede URL di licenza Creative Commons o indicazione di pubblico dominio riconosciuta e nessuna restrizione riportata dal campo dedicato. Conserva credito, URL licenza e pagina della fonte quando disponibili.
- Catalogo privato: URL HTTPS diretti di file video con autorizzazione esplicita, associati a ID IMDb (anche `tt…:stagione:episodio`). Non effettua richieste server verso questi URL: il client riproduce direttamente.
- TMDB: facoltativo, solo metadati. Inserire il token API di lettura in `TMDB_READ_TOKEN`. Senza token restano Cinemeta e alias manuali. Questo prodotto utilizza l'API TMDB ma non è approvato né certificato da TMDB.
- Le fonti esterne sono interrogate in parallelo e hanno timeout indipendenti; i risultati sono mantenuti in cache per `CACHE_SECONDS`, massimo 250 chiavi. Un errore di un provider non impedisce i risultati degli altri. Non è la cache dei file TorBox: i video esterni sono diretti, non scaricati tramite Debrid.
- Deduplicazione globale per URL, hash o nome/dimensione; ordinamento per risoluzione decrescente, cache a parità di risoluzione, poi tipo di sorgente e dimensione. Lingua o risoluzione non riconosciute vengono escluse.

Esempio `library.json` (URL fittizio, non operativo):

```json
{
  "sources": {"archive": true, "commons": true},
  "aliases": {},
  "items": {},
  "authorizedStreams": {
    "tt1234567:1:2": [{"authorized": true, "url": "https://example.org/video.mp4", "filename": "Episodio.ITA.1080p.mp4", "language": "ita", "quality": "1080p"}]
  }
}
```

Impostare `archive` o `commons` su `false` per disattivarli. I servizi esterni ricevono il titolo e l'anno richiesti; TMDB riceve l'ID IMDb. Nessuna chiave TorBox viene trasmessa a queste fonti. I video pubblici non hanno copertura garantita di film e serie commerciali recenti. Nessun indexer di torrent/Usenet di terzi o Search API TorBox è integrato in questa versione.

Riferimenti: https://archivesupport.zendesk.com/hc/en-us/articles/360018359991-Search-A-Basic-Guide ; https://www.mediawiki.org/wiki/API:Imageinfo ; https://developer.themoviedb.org/docs/finding-data


## Politica qualità e lingua (1.2)

- Risoluzione: 8K, 4K, 1440p, 1080p, 720p. Scartati SD, 1080i, risoluzione ignota e indicazioni CAM/HDCAM, TS/TC, screener, DVDRip, R5, VHS e workprint anche quando riportano un'etichetta HD. Il filtro è euristico, non misura bitrate o artefatti reali.
- Audio italiano esplicito, anche in tracce multiple; MULTI senza ITA non è sufficiente. Un tag SUB ITA non equivale ad audio ITA. I metadati dichiarati possono essere errati; non viene effettuata analisi dei file. I risultati con audio o risoluzione non riconosciuti vengono esclusi.
- Anime identificati da metadati di animazione e origine giapponese/lingua originale giapponese o indicazione esplicita di anime. Solo se non esiste alcuna versione italiana idonea tra tutte le fonti, vengono mostrati file con audio originale dichiarato e sottotitoli italiani dichiarati. Non vengono scaricati sottotitoli separati. Per titoli non riconosciuti usare `"anime": {"tt1234567": "ja"}` in `library.json` (ID fittizio). `false` disabilita l'eccezione per un titolo.
- Per il catalogo privato si possono dichiarare `audioLanguages: ["ja"]`, `subtitleLanguages: ["it"]`, `quality: "1080p"` se effettivamente presenti nel file autorizzato. `audioLanguages` ha precedenza sulle indicazioni nel nome.
- I 14 test automatici usano dati simulati e verificano filtri, ordinamento, fallback globale, API e deduplicazione. Nessun test con account reale o client Stremio.
