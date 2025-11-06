const API_BASE = 'https://dataportal.belstat.gov.by/osids-public-api/sdmx-api';
const INDICATOR_ID = '10208100004';

const FUNDING_SOURCE_MAP = {
    "Средства населения": ["14"],
    "Кредиты банков": ["10"],
    "Собств. средства организаций": ["3"],
    "Респ. бюджет": ["5"], 
    "Местные бюджеты": ["7"], 
    "Другие источники": ["4", "8", "9", "15"] 
};

/**
 * Loads and processes data from the Belstat API for housing construction.
 * @returns {Promise<object>} A promise that resolves to the structured raw data object.
 */
export async function loadDataFromAPI() {
    console.log("LOG: Starting data loading process from API...");
    const { years } = window.dashboard;
    
    try {
        const structureResponse = await fetch(`${API_BASE}/indicator/datastructure/SDMX-JSON/${INDICATOR_ID}`);
        if (!structureResponse.ok) throw new Error(`Structure API error! Status: ${structureResponse.status}`);
        const structureJSON = await structureResponse.json();
        
        const mappers = createStructureMappers(structureJSON);
        
        const allYearsData = { commissionedArea: {} };
        for (const year of years) {
            console.log(`LOG: Fetching data for year ${year}...`);
            const valuesResponse = await fetch(`${API_BASE}/indicator/values/SDMX-JSON/${INDICATOR_ID}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: getApiRequestBody(year)
            });

            if (!valuesResponse.ok) {
                console.warn(`WARN: Failed to fetch data for year ${year}. Status: ${valuesResponse.status}`);
                allYearsData.commissionedArea[year] = {};
                continue;
            }
            
            const valuesJSON = await valuesResponse.json();
            allYearsData.commissionedArea[year] = parseYearData(valuesJSON, mappers);
        }

        console.log("LOG: All data loaded and parsed successfully.", allYearsData);
        return allYearsData;

    } catch (error) {
        console.error("FATAL: Could not load data from API.", error);
        throw error;
    }
}

/**
 * Creates the request body for the API POST call for housing data.
 * @param {number} year - The year to fetch data for.
 * @returns {string} The JSON stringified request body.
 */
function getApiRequestBody(year) {
    return JSON.stringify({
        "years": [year],
        "periodicities": ["61"],
        "units": ["219"],
        "dimensionParams": {
            "razrez_594": ["919067", "919068", "919069", "919070", "919071", "919072", "919073"],
            "priznak_10764": ["3", "4", "5", "7", "8", "9", "10", "14", "15"] // Excluding total '11'
        }
    });
}

/**
 * Creates mappers from the structure response to decode API observation keys.
 */
function createStructureMappers(structureResponse) {
    const reverseFundingMap = {};
    for (const targetCategory in FUNDING_SOURCE_MAP) {
        for (const sourceId of FUNDING_SOURCE_MAP[targetCategory]) {
            reverseFundingMap[sourceId] = targetCategory;
        }
    }
    const regionApiIdToInnerCode = {
        "919067": "BYBR", "919069": "BYHO", "919070": "BYHR",
        "919073": "BYMA", "919072": "BYMI", "919068": "BYVI", "919071": "BYHM"
    };

    return { reverseFundingMap, regionApiIdToInnerCode };
}

/**
 * Parses the raw values response for a single year into a structured format.
 */
function parseYearData(valuesJSON, mappers) {
    const yearData = {};
    const { reverseFundingMap, regionApiIdToInnerCode } = mappers;

    const observations = valuesJSON?.dataSets?.[0]?.observations;
    const valueDimensions = valuesJSON?.structure?.dimensions?.observation;
    if (!observations || !valueDimensions) return {};

    const getDimInfo = (id) => {
        const pos = valueDimensions.findIndex(d => d.id === id);
        const indexToIdMap = valueDimensions[pos]?.values.map(v => v.id);
        return { pos, indexToIdMap };
    };

    const dims = {
        region: getDimInfo('razrez_594'),
        funding: getDimInfo('priznak_10764'),
        // Filter dimensions - we need to make sure we get the 'total' values for these
        periodicity: getDimInfo('priznak_134071'),
        ownership: getDimInfo('razrez_187'),
        areaType: getDimInfo('priznak_451'),
        customer: getDimInfo('priznak_1220')
    };

    // Find the index for the 'total' values within each filter dimension
    const annualDataIndex = dims.periodicity.indexToIdMap.findIndex(id => id === '28');
    const totalOwnershipIndex = dims.ownership.indexToIdMap.findIndex(id => id === '258455');
    const totalAreaTypeIndex = dims.areaType.indexToIdMap.findIndex(id => id === '507552');
    const totalCustomerIndex = dims.customer.indexToIdMap.findIndex(id => id === '983903');

    for (const obsKey in observations) {
        const keyParts = obsKey.split(':').map(p => parseInt(p, 10));
        
        // Apply filters: ensure we're getting the correct aggregated data
        if (keyParts[dims.periodicity.pos] !== annualDataIndex ||
            keyParts[dims.ownership.pos] !== totalOwnershipIndex ||
            keyParts[dims.areaType.pos] !== totalAreaTypeIndex ||
            keyParts[dims.customer.pos] !== totalCustomerIndex) {
            continue;
        }

        const value = parseFloat(observations[obsKey][0]);
        if (isNaN(value)) continue;

        const regionId = dims.region.indexToIdMap[keyParts[dims.region.pos]];
        const fundingId = dims.funding.indexToIdMap[keyParts[dims.funding.pos]];
        
        const regionCode = regionApiIdToInnerCode[regionId];
        const targetCategory = reverseFundingMap[fundingId];

        if (regionCode && targetCategory) {
            if (!yearData[regionCode]) {
                yearData[regionCode] = {
                    total: 0,
                    bySource: Object.fromEntries(window.dashboard.fundingSources.map(s => [s, 0]))
                };
            }
            yearData[regionCode].bySource[targetCategory] += value;
        }
    }

    // Calculate total for each region after aggregating by source
    for (const regionCode in yearData) {
        yearData[regionCode].total = Object.values(yearData[regionCode].bySource).reduce((sum, current) => sum + current, 0);
    }
    
    return yearData;
}
