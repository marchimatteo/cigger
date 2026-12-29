class Cigger {
    constructor(xlsxLib, storageManager) {
        this.xlsx = xlsxLib;
        this._storageManager = storageManager;
        this._urlBase = "https://divine-rain-be3a.marchimatteo.workers.dev";
        this._apiBase = "https://put.anticorruzione.it/";
    }

    /**
     * @param {Date} inizio
     * @param {Date} fine
     * @param {boolean} useCache
     * @param {string[]} stazioniAppaltanti
     */
    async getData(inizio, fine, useCache, stazioniAppaltanti) {
        const start = Math.min(inizio.getFullYear(), fine.getFullYear());
        const end = Math.max(inizio.getFullYear(), fine.getFullYear());
        const yearList = Array.from({ length: end - start + 1 }, (_, i) => start + i);

        // Se la data di inizio e fine corrisponde con l'intero anno solare, non applica il filtro,
        // ma lascia che scarichi l'anno intero
        let filtraPerDataPubblicazione = true;
        if (
            inizio.getMonth() === 0
            && inizio.getDate() === 1
            && fine.getMonth() === 11
            && fine.getDate() === 31
        ) {
            filtraPerDataPubblicazione = false;
        }
        console.log(filtraPerDataPubblicazione);

        // Prima ottiene la lista degli appalti
        const appalti = [];
        for (const stazioneAppaltante of stazioniAppaltanti) {
            for (let iYear = 0; iYear < yearList.length; iYear++) {
                const year = yearList[iYear];
                let currentPage = 0;
                let pagineTotali = 1;
                while (currentPage < pagineTotali) {
                    const data = await this._fetchAppalti(year, currentPage, stazioneAppaltante);
                    pagineTotali = data.pagineTotali;

                    // Exclude cig outside the user's desired range
                    for (const item of data.lista) {
                        const dataPubbAppalto = item?.data_pubblicazione ?? "";
                        if (
                            filtraPerDataPubblicazione
                            && dataPubbAppalto !== ""
                            && !isNaN((new Date(dataPubbAppalto)).valueOf())
                        ) {
                            if (
                                new Date(dataPubbAppalto) < inizio
                                || new Date(dataPubbAppalto) > fine
                            ) {
                                continue;
                            }
                        }

                        appalti.push(item);
                        window.dispatchEvent(new CustomEvent('updateCounterToDownload', {}));
                    }

                    currentPage++;
                    await this._sleep(1000);
                }
            }
        }

        // Poi scarica ogni singolo appalto
        const cigs = [];
        for (let iAppalti = 0; iAppalti < appalti.length; iAppalti++) {
            const cig = {}
            const idAppalto = appalti[iAppalti]._id;

            try {
                const data = await this._fetchAppalto(idAppalto, useCache);
                cig.cig = data.scheda?.BANDO?.CIG ?? "";

                const partecipantiSource = data.scheda?.PARTECIPANTI ?? "";
                const partecipantiArray = [];
                const partecipantiCFArray = [];
                if (partecipantiSource !== "") {
                    for (let iPartecipante = 0; iPartecipante < partecipantiSource.length; iPartecipante++) {
                        partecipantiArray.push(partecipantiSource[iPartecipante]?.DENOMINAZIONE ?? "");
                        partecipantiCFArray.push(partecipantiSource[iPartecipante]?.CODICE_FISCALE ?? "");
                    }
                }
                cig.partecipanti = partecipantiArray.join(", ");
                cig.partecipanti_cf = partecipantiCFArray.join(", ");

                const cpvSource = data.scheda?.BANDO?.CPV ?? "";
                const cpvCodArray = [];
                const cpvDescArray = [];
                if (cpvSource !== "") {
                    for (let iCpv = 0; iCpv < cpvSource.length; iCpv++) {
                        cpvCodArray.push(cpvSource[iCpv]?.COD_CPV ?? "");
                        cpvDescArray.push(cpvSource[iCpv]?.DESCRIZIONE_CPV ?? "");
                    }
                }
                cig.cpv = cpvCodArray.join(", ");
                cig.cpv_desc = cpvDescArray.join(", ");

                cig.data_pubblicazione = data.scheda?.PUBBLICAZIONI?.DATA_PUBBLICAZIONE ?? "";
                if (cig.data_pubblicazione !== "") {
                    cig.data_pubblicazione = new Date(cig.data_pubblicazione);
                }
                cig.data_aggiudicazione = data.scheda?.AGGIUDICAZIONE?.[0]?.DATA_AGGIUDICAZIONE_DEFINITIVA ?? "";
                if (cig.data_aggiudicazione !== "") {
                    cig.data_aggiudicazione = new Date(cig.data_aggiudicazione);
                }

                cig.importo_aggiudicazione = data.scheda?.AGGIUDICAZIONE?.[0]?.IMPORTO_AGGIUDICAZIONE ?? "";
                cig.importo_lotto = data.scheda?.BANDO?.IMPORTO_LOTTO ?? "";
                cig.oggetto_lotto = data.scheda?.BANDO?.OGGETTO_LOTTO ?? "";
                cig.oggetto_contratto = data.scheda?.BANDO?.OGGETTO_PRINCIPALE_CONTRATTO ?? "";
                cig.numero_gara = data.scheda?.BANDO?.NUMERO_GARA ?? "";
                cig.cig_accordo_quadro = data.scheda?.BANDO?.CIG_ACCORDO_QUADRO ?? "";
                cig.tipo_scelta_contraente = data.scheda?.BANDO?.TIPO_SCELTA_CONTRAENTE ?? "";
                cig.modalita_realizzazione = data.scheda?.BANDO?.MODALITA_REALIZZAZIONE ?? "";
                cig.scheda = data.referenceExt?.cod_scheda_PCP ?? "";
                cig.incaricato = data.scheda?.INCARICATI?.[0]?.CODICE_FISCALE ?? "";
                cig.stazione_appaltante = data.scheda?.STAZIONE_APPALTANTE?.DENOMINAZIONE_AMMINISTRAZIONE_APPALTANTE ?? "";


                cigs.push(cig);
                console.log(cig);
                window.dispatchEvent(new CustomEvent('updateCounterDownloaded', {}));
            } catch (e) {
                console.error(e);
                window.dispatchEvent(new CustomEvent('updateCounterErrored', {
                    detail: { value: idAppalto }
                }));
            }

            /*if (iAppalti > 10) {
                break;
            }*/
        }
        console.log(cigs);
        window.dispatchEvent(new CustomEvent('recuperaCigEnd', {}));
        this._exportToExcel(cigs);
    }

    /**
     * @param {String} cig
     * @return {Promise<String>}
     */
    async getAppaltoLinkFromCIG(cig) {
        const response = await fetch(`${this._urlBase}/put/appalti/api/v1/appalto/cig/${cig}`);

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const json = await response.json();

        if (json.length === 0) {
            throw new Error(`Appalto non trovato per il cig ${cig}`);
        }
        if (!json[0].hasOwnProperty('idAppalto')) {
            throw new Error(`ID appalto non trovato per il cig ${cig}`);
        }

        return `${this._apiBase}/put/appalti/api/v1/appalto/${json[0].idAppalto}`;
    }

    _exportToExcel (data) {
        // 1. Create a new workbook
        const workbook = this.xlsx.utils.book_new();

        // 2. Convert JSON array to a worksheet
        const worksheet = this.xlsx.utils.json_to_sheet(data);

        // 3. Append the worksheet to the workbook
        this.xlsx.utils.book_append_sheet(workbook, worksheet, "Sheet1");

        // 4. Export the file
        this.xlsx.writeFile(workbook, 'Export.xlsx');
    };

    /**
     * @param {String} anno
     * @param {Number} page
     * @param {string} stazioneAppaltante
     */
    async _fetchAppalti(anno, page, stazioneAppaltante) {
        try {
            const response = await fetch(`${this._urlBase}/put/appalti/api/v1/appalti?codiceFiscaleEnte=${stazioneAppaltante}&anno=${anno}&page=${page}&size=10000&order=-1`);

            // Check if the request was successful
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            return await response.json();
        } catch (error) {
            console.error('Batch of bad news:', error);
        }
    }

    /**
     * @param {String} appalto
     * @param {boolean} useCacheForAppalto
     */
    async _fetchAppalto(appalto, useCacheForAppalto) {
        const url = `${this._urlBase}/put/appalti/api/v1/appalto/${appalto}`;

        if (useCacheForAppalto) {
            try {
                const cachedResponse = await this._storageManager.getWebCacheItem(url);
                if (cachedResponse !== null) {
                    return cachedResponse;
                }
            } catch (error) {
                console.error('Error while trying to retrieve a cached response inside _fetchAppalto:', error);
            }
        }

        await this._sleep(1000);
        try {
            const response = await fetch(url);

            // Check if the request was successful
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const responseJson = await response.json();
            try {
                this._storageManager.setWebCacheItem(url, responseJson);
            } catch (error) {
                console.error('Error while trying to cache a response inside _fetchAppalto:', error);
            }


            return responseJson;
        } catch (error) {
            console.error('Batch of bad news:', error);
        }
    }

    async _sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

export { Cigger };
