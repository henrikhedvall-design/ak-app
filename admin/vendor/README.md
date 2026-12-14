# Kartmotorn på adminsidan

`maptiler-leaflet.js` är MapTilers tillägg för Leaflet (@maptiler/leaflet-maptilersdk 4.1.1) ihop med
MapTiler SDK JS 3.11.2, byggt till en fil med esbuild. `maptiler-sdk.css` hör till.

Med den räknar MapTiler adminsidans kartor som sessions i stället för ett anrop per kartruta (14 dec).
Filerna får bara användas med MapTilers tjänst: https://www.maptiler.com/terms/jsmodule/

Bygga om:

    npm i @maptiler/leaflet-maptilersdk leaflet esbuild
    echo 'export default window.L;' > shim.js
    echo 'import { MaptilerLayer, Language } from "@maptiler/leaflet-maptilersdk"; window.akMaptiler = { MaptilerLayer, Language };' > entry.js
    npx esbuild entry.js --bundle --minify --format=iife --alias:leaflet=./shim.js --target=es2020 --legal-comments=none --outfile=maptiler-leaflet.js
