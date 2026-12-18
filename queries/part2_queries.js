// queries/part2_queries.js
// Запуск: mongosh "ВАШ_URI" --file queries/part2_queries.js
db = db.getSiblingDB("spotify");

// ======================================================
// Завдання 1. Треки для вечірки
// ======================================================
print("\n=== Завдання 1. Треки для вечірки ===");

const partyFilter = {
    "audio_features.danceability": { $gt: 0.7 },
    "audio_features.energy": { $gt: 0.7 },
    duration_ms: { $gte: 180000, $lte: 300000 }
};

print("Знайдено: " + db["tracks"].countDocuments(partyFilter));

db["tracks"].find(partyFilter, {
    _id: 0,
    track_name: 1,
    duration_ms: 1,
    "audio_features.danceability": 1,
    "audio_features.energy": 1
})
    .limit(5)
    .forEach(doc => printjson(doc));


// ======================================================
// Завдання 2. Виконавці, у яких усі треки популярні
// ======================================================
print("\n=== Завдання 2. Виконавці, у яких усі треки популярні ===");

db["tracks"].aggregate([
    // Рахуємо трек лише одного разу, якщо він має декілька жанрів
    {
        $group: {
            _id: "$track_id",
            artists: { $first: "$artists" },
            popularity: { $max: "$popularity" }
        }
    },
    { $unwind: "$artists" },
    {
        $group: {
            _id: "$artists",
            track_count: { $sum: 1 },
            min_popularity: { $min: "$popularity" },
            avg_popularity: { $avg: "$popularity" }
        }
    },
    { $match: { track_count: { $gte: 3 }, min_popularity: { $gte: 60 } } },
    // _id наприкінці робить порядок стабільним за однакових значень
    { $sort: { avg_popularity: -1, track_count: -1, _id: 1 } },
    { $limit: 20 },
    {
        $project: {
            _id: 0,
            artist: "$_id",
            track_count: 1,
            min_popularity: { $round: ["$min_popularity", 1] },
            avg_popularity: { $round: ["$avg_popularity", 1] }
        }
    }
], { allowDiskUse: true }).forEach(doc => printjson(doc));

// ======================================================
// Завдання 3. Нетипові треки
// ======================================================
print("\n=== Завдання 3. Нетипові треки ===");

db["tracks"].aggregate([
    // Статистика по жанру + усі треки жанру в масиві
    {
        $group: {
            _id: "$track_genre",
            mean_tempo: { $avg: "$audio_features.tempo" },
            std_tempo: { $stdDevPop: "$audio_features.tempo" },
            tracks: {
                $push: {
                    _id: "$_id",
                    track_name: "$track_name",
                    popularity: "$popularity",
                    artists: "$artists",
                    audio_features: { tempo: "$audio_features.tempo" }
                }
            }
        }
    },
    {
        $addFields: {
            threshold: { $add: ["$mean_tempo", { $multiply: [2, "$std_tempo"] }] }
        }
    },
    {
        $project: {
            _id: 0,
            genre: "$_id",
            avg_tempo: "$mean_tempo",
            outlier_threshold: "$threshold",
            outlier_tracks: {
                $filter: {
                    input: "$tracks",
                    as: "track",
                    cond: { $gt: ["$$track.audio_features.tempo", "$threshold"] }
                }
            }
        }
    },
    { $sort: { genre: 1 } },
], { allowDiskUse: true }).forEach(doc => printjson(doc));

// ======================================================
// Завдання 4. Треки для фонової роботи
// ======================================================
print("\n=== Завдання 4. Треки для фонової роботи ===");

const backgroundFilter = {
    "audio_features.loudness": { $lt: -10 },
    "audio_features.speechiness": { $lt: 0.1 },
    "audio_features.instrumentalness": { $gt: 0.5 },
    explicit: { $in: [false, "False", "false"] }
};

print("Знайдено: " + db["tracks"].countDocuments(backgroundFilter));

db["tracks"].find(backgroundFilter, {
    _id: 0,
    track_name: 1,
    artists: 1,
    track_genre: 1,
    popularity: 1,
    explicit: 1,
    "audio_features.loudness": 1,
    "audio_features.speechiness": 1,
    "audio_features.instrumentalness": 1
})
    .sort({ popularity: -1 })
    .limit(5)
    .forEach(doc => printjson(doc));
