const express = require('express');
const cors = require('cors');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const { GoogleGenerativeAI } = require("@google/generative-ai");
require('dotenv').config();

// --- CONFIGURATIONS ---
const app = express();
const PORT = 3000;

cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
});

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const storage = multer.memoryStorage();
const upload = multer({ storage: storage });
const fileDatabase = {};

// --- MIDDLEWARE ---
app.use(cors());
app.use(express.json());

// --- HELPER FUNCTION ---
function fileToGenerativePart(buffer, mimeType) {
  return { inlineData: { data: buffer.toString("base64"), mimeType } };
}

// --- API ROUTES ---

// POST /upload
app.post('/upload', upload.single('file'), async (req, res) => {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded.' });
    try {
        const b64 = Buffer.from(req.file.buffer).toString('base64');
        let dataURI = "data:" + req.file.mimetype + ";base64," + b64;
        const cloudinaryResult = await cloudinary.uploader.upload(dataURI, {
            resource_type: 'auto',
            public_id: req.file.originalname.split('.')[0].replace(/\s/g, '_')
        });
        const fileId = cloudinaryResult.public_id;
        fileDatabase[fileId] = {
            cloudinaryUrl: cloudinaryResult.secure_url,
            fileName: req.file.originalname,
            mimeType: req.file.mimetype,
            buffer: req.file.buffer,
        };
        console.log(`File ${fileId} uploaded and stored.`);
        res.status(200).json({ message: 'File uploaded successfully', fileId: fileId, url: cloudinaryResult.secure_url });
    } catch (error) {
        console.error("Server error during file upload:", error);
        res.status(500).json({ message: 'Server error during file processing.' });
    }
});

// GET /files
app.get('/files', (req, res) => {
    const files = Object.entries(fileDatabase).map(([fileId, data]) => ({
        fileId: fileId,
        fileName: data.fileName,
        url: data.cloudinaryUrl,
        mimeType: data.mimeType
    }));
    res.status(200).json(files);
});

// GET /download/:fileId
app.get('/download/:fileId', (req, res) => {
    const { fileId } = req.params;
    const fileData = fileDatabase[fileId];
    if (!fileData) return res.status(404).json({ message: 'File not found.' });
    res.setHeader('Content-Disposition', `attachment; filename="${fileData.fileName}"`);
    res.setHeader('Content-Type', fileData.mimeType);
    res.send(fileData.buffer);
});

// *** NEW: DELETE /delete/:fileId ***
app.delete('/delete/:fileId', async (req, res) => {
    const { fileId } = req.params;
    const fileData = fileDatabase[fileId];

    if (!fileData) {
        return res.status(404).json({ message: 'File not found in database.' });
    }

    try {
        // Step 1: Delete from Cloudinary
        await cloudinary.uploader.destroy(fileId, { resource_type: 'raw' });
        await cloudinary.uploader.destroy(fileId, { resource_type: 'image' });

        // Step 2: Delete from our in-memory database
        delete fileDatabase[fileId];

        console.log(`File ${fileId} deleted successfully.`);
        res.status(200).json({ message: 'File deleted successfully from server and Cloudinary.' });

    } catch (error) {
        console.error("Error deleting file:", error);
        res.status(500).json({ message: 'Error deleting file.' });
    }
});

// POST /ask
app.post('/ask', async (req, res) => {
    const { question, fileId } = req.body;
    if (!question || !fileId) return res.status(400).json({ message: 'Missing question or fileId.' });
    const fileData = fileDatabase[fileId];
    if (!fileData) return res.status(404).json({ message: 'File not found. Please upload it again.' });
    try {
        const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash-latest" });
        const prompt = `You are an intelligent assistant. Analyze the provided file and give a concise, accurate answer to the user's question. If the file is a document or image with text, act as an OCR and answer based on the text. Question: "${question}"`;
        const imageParts = [fileToGenerativePart(fileData.buffer, fileData.mimeType)];
        const result = await model.generateContent([prompt, ...imageParts]);
        const response = await result.response;
        const answer = response.text();
        res.status(200).json({ answer });
    } catch (error) {
        console.error("Google Gemini API error:", error);
        res.status(500).json({ message: 'Failed to get a response from the AI.' });
    }
});

// --- START SERVER ---
app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
