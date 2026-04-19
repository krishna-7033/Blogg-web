require("dotenv").config();
const express = require("express");
const bodyParser = require("body-parser");
const morgan = require("morgan");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const mongoose = require("mongoose");
const session = require("express-session");
const MongoStore = require("connect-mongo");
const bcrypt = require("bcrypt");


const app = express();
// app.use(morgan("tiny"));

app.set("view engine", "ejs");
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static("public"));

const mongoDbUri = process.env.MONGODB_URI || "";
const useMongo = Boolean(mongoDbUri);
let isMongoReady = false;

const sessionConfig = {
    secret: process.env.SESSION_SECRET || "change-this-secret-in-production",
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: 1000 * 60 * 60 * 24 * 7
    }
};

if (useMongo) {
    sessionConfig.store = MongoStore.create({ mongoUrl: mongoDbUri });
}

app.use(session(sessionConfig));

app.use(function (req, res, next) {
    res.locals.currentUser = req.session.user || null;
    next();
});

const uploadsDir = path.join(__dirname, "public", "uploads");
if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
}

let User = null;
let Post = null;

const memoryUsers = [];
const memoryPosts = [];
let memoryIdCounter = 1;

if (useMongo) {
    const userSchema = new mongoose.Schema({
        username: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            lowercase: true
        },
        passwordHash: {
            type: String,
            required: true
        }
    }, {
        timestamps: true
    });

    const postSchema = new mongoose.Schema({
        title: {
            type: String,
            required: true,
            trim: true
        },
        content: {
            type: String,
            required: true,
            trim: true
        },
        photoPath: {
            type: String,
            default: ""
        },
        author: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        }
    }, {
        timestamps: true
    });

    User = mongoose.model("User", userSchema);
    Post = mongoose.model("Post", postSchema);
}

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, uploadsDir);
    },
    filename: function (req, file, cb) {
        const extension = path.extname(file.originalname);
        const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${extension}`;
        cb(null, uniqueName);
    }
});

const upload = multer({ storage: storage });

function shouldUseMongo() {
    return useMongo && isMongoReady;
}

async function initializeDatabase() {
    if (!useMongo) {
        console.log("MONGODB_URI not set. Running in local in-memory mode.");
        await ensureDemoUser();
        return;
    }

    try {
        await mongoose.connect(mongoDbUri);
        isMongoReady = true;
        console.log("MongoDB connected successfully");
        await ensureDemoUser();
    } catch (err) {
        console.log("MongoDB connection error:", err.message || err);
        console.log("Falling back to local in-memory mode.");
        isMongoReady = false;
        await ensureDemoUser();
    }
}

async function findUserByUsername(username) {
    if (shouldUseMongo()) {
        return User.findOne({ username: username });
    }
    return memoryUsers.find(function (user) {
        return user.username === username;
    }) || null;
}

async function createUser(username, passwordHash) {
    if (shouldUseMongo()) {
        return User.create({ username: username, passwordHash: passwordHash });
    }

    const newUser = {
        _id: String(memoryIdCounter++),
        username: username,
        passwordHash: passwordHash,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };
    memoryUsers.push(newUser);
    return newUser;
}

async function getPostsForHome(sessionUser) {
    if (shouldUseMongo()) {
        const posts = await Post.find({}).populate("author", "username").sort({ createdAt: -1 });
        return posts.map(function (post) {
            return {
                ...post.toObject(),
                postedAt: formatPostedAt(post.createdAt),
                canManage: isOwner(post, sessionUser)
            };
        });
    }

    return memoryPosts.slice().sort(function (a, b) {
        return new Date(b.createdAt) - new Date(a.createdAt);
    }).map(function (post) {
        const author = memoryUsers.find(function (user) {
            return String(user._id) === String(post.authorId);
        });
        return {
            ...post,
            author: author ? { _id: author._id, username: author.username } : null,
            postedAt: formatPostedAt(post.createdAt),
            canManage: isOwner(post, sessionUser)
        };
    });
}

async function createPost(postInput) {
    if (shouldUseMongo()) {
        return Post.create({
            title: postInput.title,
            content: postInput.content,
            photoPath: postInput.photoPath,
            author: postInput.authorId
        });
    }

    const newPost = {
        _id: String(memoryIdCounter++),
        title: postInput.title,
        content: postInput.content,
        photoPath: postInput.photoPath,
        authorId: postInput.authorId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };
    memoryPosts.push(newPost);
    return newPost;
}

async function findPostById(postId, includeAuthor) {
    if (shouldUseMongo()) {
        const query = Post.findById(postId);
        if (includeAuthor) {
            query.populate("author", "username");
        }
        return query;
    }

    const post = memoryPosts.find(function (item) {
        return String(item._id) === String(postId);
    });
    if (!post) {
        return null;
    }

    if (!includeAuthor) {
        return post;
    }

    const author = memoryUsers.find(function (user) {
        return String(user._id) === String(post.authorId);
    });

    return {
        ...post,
        author: author ? { _id: author._id, username: author.username } : null
    };
}

async function updatePostById(postId, updates) {
    if (shouldUseMongo()) {
        const post = await Post.findById(postId);
        if (!post) {
            return null;
        }
        post.title = updates.title;
        post.content = updates.content;
        if (updates.photoPath) {
            post.photoPath = updates.photoPath;
        }
        await post.save();
        return post;
    }

    const post = memoryPosts.find(function (item) {
        return String(item._id) === String(postId);
    });
    if (!post) {
        return null;
    }

    post.title = updates.title;
    post.content = updates.content;
    if (updates.photoPath) {
        post.photoPath = updates.photoPath;
    }
    post.updatedAt = new Date().toISOString();
    return post;
}

async function deletePostById(postId) {
    if (shouldUseMongo()) {
        await Post.findByIdAndDelete(postId);
        return;
    }

    const postIndex = memoryPosts.findIndex(function (item) {
        return String(item._id) === String(postId);
    });
    if (postIndex >= 0) {
        memoryPosts.splice(postIndex, 1);
    }
}

function isOwner(post, user) {
    if (!post || !user) {
        return false;
    }
    const authorId = post.authorId || (post.author && (post.author._id || post.author));
    if (!authorId) {
        return false;
    }
    return String(authorId) === String(user.id);
}

function requireAuth(req, res, next) {
    if (!req.session.user) {
        return res.redirect("/login");
    }
    next();
}

function formatPostedAt(dateValue) {
    if (!dateValue) {
        return "Unknown time";
    }

    const parsedDate = new Date(dateValue);
    if (Number.isNaN(parsedDate.getTime())) {
        return "Unknown time";
    }

    return parsedDate.toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

app.get("/", async function (req, res) {
    try {
        const postsWithMeta = await getPostsForHome(req.session.user);
        res.render("home", { posts: postsWithMeta });
    } catch (err) {
        res.status(500).send("Failed to load posts");
    }
});

app.get("/register", function (req, res) {
    if (req.session.user) {
        return res.redirect("/");
    }
    res.render("register", { error: "" });
});

app.post("/register", async function (req, res) {
    try {
        const username = (req.body.username || "").trim().toLowerCase();
        const password = (req.body.password || "").trim();

        if (!username || !password) {
            return res.status(400).render("register", { error: "Username and password are required." });
        }

        if (password.length < 6) {
            return res.status(400).render("register", { error: "Password must be at least 6 characters." });
        }

        const existingUser = await findUserByUsername(username);
        if (existingUser) {
            return res.status(400).render("register", { error: "Username already exists." });
        }

        const passwordHash = await bcrypt.hash(password, 10);
        const newUser = await createUser(username, passwordHash);
        req.session.user = {
            id: String(newUser._id),
            username: newUser.username
        };
        res.redirect("/");
    } catch (err) {
        res.status(500).render("register", { error: "Unable to register right now." });
    }
});

app.get("/login", function (req, res) {
    if (req.session.user) {
        return res.redirect("/");
    }
    res.render("login", { error: "" });
});

app.post("/login", async function (req, res) {
    try {
        const username = (req.body.username || "").trim().toLowerCase();
        const password = (req.body.password || "").trim();

        const user = await findUserByUsername(username);
        if (!user) {
            return res.status(400).render("login", { error: "Invalid username or password." });
        }

        const isValidPassword = await bcrypt.compare(password, user.passwordHash);
        if (!isValidPassword) {
            return res.status(400).render("login", { error: "Invalid username or password." });
        }

        req.session.user = {
            id: String(user._id),
            username: user.username
        };
        res.redirect("/");
    } catch (err) {
        res.status(500).render("login", { error: "Unable to login right now." });
    }
});

app.post("/logout", function (req, res) {
    req.session.destroy(function () {
        res.redirect("/login");
    });
});

app.get("/compose", requireAuth, function (req, res) {
    res.render("compose");
});

app.post("/compose", requireAuth, upload.single("photo"), async function (req, res) {
    try {
        await createPost({
            title: req.body.title,
            content: req.body.content,
            photoPath: req.file ? `/uploads/${req.file.filename}` : "",
            authorId: req.session.user.id
        });
        res.redirect("/");
    } catch (err) {
        res.status(500).send("Failed to create post");
    }
});

app.get("/post/:postId", async function (req, res) {
    try {
        const selectedPost = await findPostById(req.params.postId, true);
        if (!selectedPost) {
            return res.render("post", { post: null });
        }

        const post = {
            ...(typeof selectedPost.toObject === "function" ? selectedPost.toObject() : selectedPost),
            postedAt: formatPostedAt(selectedPost.createdAt),
            canManage: isOwner(selectedPost, req.session.user)
        };
        res.render("post", { post: post });
    } catch (err) {
        res.render("post", { post: null });
    }
});

app.get("/edit/:postId", requireAuth, async function (req, res) {
    try {
        const selectedPost = await findPostById(req.params.postId, false);
        if (!selectedPost || !isOwner(selectedPost, req.session.user)) {
            return res.status(403).render("edit", { post: null, error: "You can only edit your own posts." });
        }
        const post = typeof selectedPost.toObject === "function" ? selectedPost.toObject() : selectedPost;
        res.render("edit", { post: post, error: "" });
    } catch (err) {
        res.status(500).render("edit", { post: null, error: "Unable to open this post." });
    }
});

app.post("/edit/:postId", requireAuth, upload.single("photo"), async function (req, res) {
    try {
        const selectedPost = await findPostById(req.params.postId, false);
        if (!selectedPost || !isOwner(selectedPost, req.session.user)) {
            return res.status(403).send("Not allowed");
        }

        const updatedPost = await updatePostById(req.params.postId, {
            title: req.body.title,
            content: req.body.content,
            photoPath: req.file ? `/uploads/${req.file.filename}` : ""
        });
        res.redirect(`/post/${updatedPost._id}`);
    } catch (err) {
        res.status(500).send("Failed to update post");
    }
});

app.post("/delete/:postId", requireAuth, async function (req, res) {
    try {
        const selectedPost = await findPostById(req.params.postId, false);
        if (!selectedPost || !isOwner(selectedPost, req.session.user)) {
            return res.status(403).send("Not allowed");
        }
        await deletePostById(req.params.postId);
        res.redirect("/");
    } catch (err) {
        res.status(500).send("Failed to delete post");
    }
});

async function ensureDemoUser() {
    const demoUsers = [
        { username: "krishna", password: "krishna" },
        { username: "ayush", password: "ayush" }
    ];

    try {
        for (const demoUser of demoUsers) {
            const existingUser = await findUserByUsername(demoUser.username);
            if (existingUser) {
                continue;
            }

            const passwordHash = await bcrypt.hash(demoUser.password, 10);
            await createUser(demoUser.username, passwordHash);
            console.log(`Demo user created: ${demoUser.username}`);
        }
    } catch (err) {
        console.log("Failed to create demo users:", err);
    }
}

const PORT = process.env.PORT || 3000;
app.listen(PORT, function () {
    console.log(`Server running on port ${PORT}`);
});

initializeDatabase();