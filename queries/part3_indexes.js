// part3_indexes.js
// Запуск: mongosh "ВАШ_URI" --file part3_indexes.js
db = db.getSiblingDB("spotify");

// ======================================================
// Допоміжні функції
// ======================================================

// Збирає назви стадій плану зверху вниз, напр. ["SORT", "COLLSCAN"]
function getStages(plan) {
    if (!plan) return [];
    const node = plan.queryPlan || plan; // у нових версіях план може бути у queryPlan
    const children = node.inputStages || (node.inputStage ? [node.inputStage] : []);
    return [node.stage].concat(...children.map(getStages));
}

// Знаходить стадію IXSCAN у плані (або повертає null)
function findIxscan(plan) {
    if (!plan) return null;
    const node = plan.queryPlan || plan;
    if (node.stage === "IXSCAN") return node;
    const children = node.inputStages || (node.inputStage ? [node.inputStage] : []);
    for (const child of children) {
        const found = findIxscan(child);
        if (found) return found;
    }
    return null;
}

// Виконує explain() і друкує головні показники
function analyze(title, filter, sort = {}) {
    const result = db.tracks.find(filter).sort(sort).explain("executionStats");
    const plan = result.queryPlanner.winningPlan;
    const stats = result.executionStats;
    const ixscan = findIxscan(plan);

    print("\n=== " + title + " ===");
    print("Стадії плану:        " + getStages(plan).join(" <- "));
    print("Індекс:              " + (ixscan ? ixscan.indexName : "не використовується"));
    print("nReturned:           " + stats.nReturned);
    print("totalKeysExamined:   " + stats.totalKeysExamined);
    print("totalDocsExamined:   " + stats.totalDocsExamined);
    print("executionTimeMillis: " + stats.executionTimeMillis);
    if (ixscan) {
        print("indexBounds:");
        printjson(ixscan.indexBounds);
    }
}

// Видаляє індекс від попереднього запуску, щоб аналіз "до" був коректним
function dropIndexIfExists(name) {
    if (db.tracks.getIndexes().some(index => index.name === name)) {
        db.tracks.dropIndex(name);
    }
}

const GENRE_INDEX = "genre_popularity_danceability";
const WORK_INDEX = "explicit_instrumentalness_speechiness";

dropIndexIfExists(GENRE_INDEX);
dropIndexIfExists(WORK_INDEX);

// ======================================================
// Завдання 1. Аналіз запиту та індексація
// ======================================================
const popFilter = {
    track_genre: "pop",
    "audio_features.danceability": { $gte: 0.7 }
};
const popSort = { popularity: -1 };

analyze("Завдання 1: ДО створення індексу", popFilter, popSort);

// Складений індекс за правилом ESR:
//   Equality - track_genre (точний збіг)
//   Sort     - popularity (сортування)
//   Range    - audio_features.danceability (діапазон)
db.tracks.createIndex(
    { track_genre: 1, popularity: -1, "audio_features.danceability": 1 },
    { name: GENRE_INDEX }
);
print("\nСтворено індекс: " + GENRE_INDEX);

analyze("Завдання 1: ПІСЛЯ створення індексу", popFilter, popSort);

// ======================================================
// Завдання 2. Індекс для пошуку музики для роботи
// ======================================================
const workFilter = {
    // після імпорту з CSV explicit може бути рядком "False", а не boolean
    explicit: { $in: [false, "False", "false"] },
    "audio_features.instrumentalness": { $gt: 0.5 },
    "audio_features.speechiness": { $lt: 0.1 }
};

analyze("Завдання 2: ДО створення індексу", workFilter);

// Спочатку поле з точним збігом (explicit), потім поля з діапазонами.
// instrumentalness стоїть перед speechiness, бо умова > 0.5 зазвичай
// відсіює більше треків, ніж speechiness < 0.1
db.tracks.createIndex(
    {
        explicit: 1,
        "audio_features.instrumentalness": 1,
        "audio_features.speechiness": 1
    },
    { name: WORK_INDEX }
);
print("\nСтворено індекс: " + WORK_INDEX);

analyze("Завдання 2: ПІСЛЯ створення індексу", workFilter);