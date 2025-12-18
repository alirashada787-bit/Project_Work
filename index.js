const express = require('express');
const path = require('path');
const { Pool } = require('pg'); // استيراد كائن Pool للاتصال بـ PostgreSQL
const app = express();
const port = 3000;

const bodyParser = require('body-parser');
const fs = require('fs');         // *مكتبة جديدة لقراءة الملفات

// ... باقي الإعدادات

// **********************************************
// 1. إعدادات اتصال قاعدة بيانات PostgreSQL
// يجب عليك تعديل هذه القيم لتطابق بيانات قاh عدة بياناتك
// **********************************************
const pool = new Pool({
    user: 'postgres',       // <== (1) اسم مستخدم قاعدة البيانات (مثل: postgres)
    host: 'localhost',          // عنوان الخادم (عادةً localhost)
    database: 'complaint_db', // <== (2) اسم قاعدة البيانات التي أنشأتها
    password: '1234', // <== (3) كلمة مرور قاعدة البيانات
    port: 5432,                 // المنفذ الافتراضي لـ PostgreSQL
});

// اختبار الاتصال بقاعدة البيانات عند بدء تشغيل الخادم
pool.connect((err, client, release) => {
    if (err) {
        return console.error('❌ خطأ في الاتصال بقاعدة بيانات PostgreSQL، يرجى مراجعة الإعدادات (user, password, database):', err.stack);
    }
    client.query('SELECT NOW()', (err, result) => {
        release(); // تحرير الاتصال مرة أخرى
        if (err) {
            return console.error('❌ خطأ في تنفيذ استعلام تجريبي:', err.stack);
        }
        console.log(`✅ تم الاتصال بقاعدة البيانات بنجاح في: ${result.rows[0].now}`);
    });
});


// تفعيل أدوات قراءة البيانات المرسلة من النموذج (هذا ضروري لـ req.body)
app.use(express.urlencoded({ extended: true }));

// تحديد مجلد public للملفات الثابتة (مثل index.html)
app.use(express.static(path.join(__dirname, 'public')));

// معالجة طلب GET للصفحة الرئيسية (عرض النموذج)
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// **********************************************
// 2. معالجة البيانات وحفظها في PostgreSQL (POST Request)
// **********************************************
app.post('/submit-complaint', async (req, res) => {
    const ticketId = req.body.ticketId;
    const complaintText = req.body.complaint;

    // التحقق البسيط من وجود البيانات
    if (!ticketId || !complaintText) {
        return res.status(400).send('الرجاء تعبئة جميع الحقول المطلوبة.');
    }

    // استعلام SQL لإدخال البيانات بأمان (باستخدام $1 و $2 لمنع SQL Injection)
    const queryText = 
        'INSERT INTO complaints(ticket_id, complaint_text) VALUES($1, $2) RETURNING id';
    
    // القيم التي سيتم إدخالها
    const queryValues = [ticketId, complaintText];

    try {
        // تنفيذ الاستعلام في قاعدة البيانات
        const result = await pool.query(queryText, queryValues);
        const newComplaintId = result.rows[0].id; // الحصول على ID الشكوى الجديدة
        
        console.log(`✅ تم حفظ شكوى جديدة بنجاح في برقم قاعدة البيانات: ${newComplaintId}`);

        // إرسال صفحة تأكيد للمستخدم
        res.send(`
            <!DOCTYPE html>
            <html lang="ar" dir="rtl">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>تم الإرسال</title>
                <script src="https://cdn.tailwindcss.com"></script>
            </head>
            <body class="bg-gray-100 flex items-center justify-center min-h-screen text-center">
                <div class="bg-white p-8 rounded-xl shadow-2xl w-full max-w-md">
                    <h2 class="text-3xl font-bold mb-4 text-green-600">✅ تم استلام الشكوى و حفظها فى قاعدة البيانات بنجاح !</h2>
                    <p class="text-gray-700 mb-2">رقم الشكوى المُرسل: <span class="font-mono text-purple-600">${ticketId}</span></p>
                    <p class="text-gray-700 mb-2">رقم الحفظ في قاعدة البيانات: <span class="font-mono text-purple-600">${newComplaintId}</span></p>
                    <a href="/" class="text-blue-500 hover:underline mt-4 block">العودة إلى نموذج الشكاوى</a>
                </div>
            </body>
            </html>
        `);

    } catch (error) {
        console.error('❌ خطأ في حفظ الشكوى في قاعدة بيانات PostgreSQL:', error.stack);
        res.status(500).send('حدث خطأ داخلي أثناء حفظ الشكوى.');
    }
});

// **********************************************
// 3. مسار لعرض صفحة إدارة الأسئلة الشائعة (FAQ) - العرض النظيف
// **********************************************
app.get('/faq', async (req, res) => {
    try {
        // سحب جميع الأسئلة والإجابات
        const result = await pool.query('SELECT id, question, answer FROM faq ORDER BY id ASC');
        const faqs = result.rows; 

        // 1. بناء نماذج العرض الثابت (Review Blocks) بشكل ديناميكي
        let reviewBlocks = '';
        if (faqs.length === 0) {
            reviewBlocks = `
                <p class="text-center text-gray-500 p-4 border rounded-lg">لا توجد أسئلة شائعة مسجلة بعد.</p>
            `;
        } else {
            faqs.forEach(faq => {
                reviewBlocks += `
                    <div class="space-y-3 p-4 border border-yellow-300 rounded-lg bg-yellow-50 shadow-md">
                        <div class="pb-2 border-b border-yellow-400">
                            <label class="block text-sm font-bold text-gray-700">السؤال (ID: ${faq.id}):</label>
                            <p class="mt-1 text-lg font-semibold text-gray-800">${faq.question}</p>
                        </div>
                        <div>
                            <label class="block text-sm font-bold text-gray-700">الإجابة:</label>
                            <p class="mt-1 text-base text-gray-600 whitespace-pre-wrap">${faq.answer}</p>
                        </div>
                    </div>
                `;
            });
        }
        
        // 2. توليد صفحة HTML الكاملة
        const htmlPage = `
            <!DOCTYPE html>
            <html lang="ar" dir="rtl">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>إضافة ومراجعة الأسئلة الشائعة</title>
                <script src="https://cdn.tailwindcss.com"></script>
            </head>
            <body class="bg-gray-100 p-8">

                <div class="max-w-xl mx-auto bg-white p-8 rounded-xl shadow-2xl">
                    <h1 class="text-3xl font-bold mb-8 text-center text-blue-700">إضافة ومراجعة الأسئلة الشائعة</h1>

                    <h2 class="text-2xl font-semibold mb-4 text-green-600">إضافة سؤال جديد (Add New FAQ)</h2>
                    <form action="/add-faq" method="POST" class="space-y-4 p-4 border border-green-300 rounded-lg mb-8 bg-green-50">
                        <div>
                            <label for="new_question" class="block text-sm font-medium text-gray-700">السؤال:</label>
                            <input type="text" id="new_question" name="question" placeholder="أدخل السؤال الجديد هنا" required
                                class="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-green-500 focus:border-green-500">
                        </div>
                        <div>
                            <label for="new_answer" class="block text-sm font-medium text-gray-700">الإجابة:</label>
                            <textarea id="new_answer" name="answer" rows="3" placeholder="أدخل إجابتك هنا" required
                                class="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-green-500 focus:border-green-500"></textarea>
                        </div>
                        <button type="submit" class="w-full bg-blue-600 text-white py-2 px-4 rounded-md hover:bg-blue-700 transition duration-150">
                            إضافة (Add)
                        </button>
                    </form>

                    <h2 class="text-2xl font-semibold mb-4 text-yellow-600"> الأسئلة الشائعة </h2>
                    
                    <div id="existing-faqs" class="space-y-6">
                        ${reviewBlocks}
                    </div>
                    
                    <div class="mt-8 text-center">
                         <a href="/" class="text-blue-500 hover:text-blue-700 font-semibold transition duration-150">العودة إلى نموذج الشكاوى</a>
                    </div>
                </div>
            </body>
            </html>
        `;

        res.send(htmlPage);

    } catch (error) {
        console.error('❌ خطأ في استرداد الأسئلة الشائعة:', error.stack);
        res.status(500).send('حدث خطأ داخلي أثناء محاولة عرض صفحة المراجعة.');
    }
});

// **********************************************
// 4. مسار POST لإضافة سؤال جديد
// **********************************************
app.post('/add-faq', async (req, res) => {
    const { question, answer } = req.body;

    if (!question || !answer) {
        return res.status(400).send('الرجاء تعبئة حقل السؤال والإجابة.');
    }

    const queryText = 'INSERT INTO faq(question, answer) VALUES($1, $2) RETURNING id';
    const queryValues = [question, answer];

    try {
        await pool.query(queryText, queryValues);
        console.log(`✅ تم إضافة سؤال جديد بنجاح: ${question}`);
        
        // إعادة التوجيه إلى صفحة الإدارة بعد الحفظ
        res.redirect('/faq'); 
    } catch (error) {
        console.error('❌ خطأ في حفظ السؤال الجديد:', error.stack);
        res.status(500).send('حدث خطأ داخلي أثناء حفظ السؤال.');
    }
});

// **********************************************
// 5. مسار POST لتحديث سؤال موجود
// **********************************************
app.post('/update-faq/:id', async (req, res) => {
    const faqId = req.params.id; 
    const { question, answer } = req.body;

    if (!question || !answer) {
        return res.status(400).send('الرجاء تعبئة حقل السؤال والإجابة.');
    }

    const queryText = 'UPDATE faq SET question = $1, answer = $2 WHERE id = $3';
    const queryValues = [question, answer, faqId];

    try {
        await pool.query(queryText, queryValues);
        console.log(`✅ تم تحديث السؤال برقم ID: ${faqId}`);
        
        // إعادة التوجيه إلى صفحة الإدارة بعد التحديث
        res.redirect('/faq'); 
    } catch (error) {
        console.error('❌ خطأ في تحديث السؤال:', error.stack);
        res.status(500).send('حدث خطأ داخلي أثناء تحديث السؤال.');
    }
});

// **********************************************
// 7. مسار لعرض صفحة الاستبيان (من ملف منفصل: survey.html)
// **********************************************
app.get('/survey', (req, res) => {
    // تحديد المسار الكامل لملف survey.html
    const filePath = path.join(__dirname, 'survey.html');

    // قراءة محتوى الملف بشكل غير متزامن
    fs.readFile(filePath, 'utf8', (err, data) => {
        if (err) {
            console.error('❌ خطأ في قراءة ملف الاستبيان:', err);
            // قد يكون خطأ 404 إذا لم يجد الملف
            return res.status(500).send('حدث خطأ داخلي: تعذر قراءة ملف الاستبيان.');
        }
        // إرسال محتوى HTML للمتصفح
        res.send(data);
    });
});

// **********************************************
// 8. مسار POST لاستقبال بيانات الاستبيان (للتجربة حالياً)
// **********************************************

// **********************************************
// 8. مسار POST لاستقبال وحفظ بيانات الاستبيان
// **********************************************
app.post('/submit-survey', async (req, res) => {
    // 1. استخراج البيانات من النموذج (مطابقة لحقول الإدخال في survey.html)
    // لاحظ أن أسماء المتغيرات هنا تطابق الحقل name="" في نموذج HTML
    const { satisfaction, response_speed, comments } = req.body; 

    // 2. التحقق من وجود البيانات الأساسية (NOT NULL في الجدول)
    if (!satisfaction || !response_speed) {
        return res.status(400).send('الرجاء الإجابة على جميع الأسئلة المطلوبة في الاستبيان.');
    }

    // 3. بناء استعلام الإدخال الآمن
    const queryText = `
        INSERT INTO survey_responses(satisfaction, response_speed, comments)
        VALUES($1, $2, $3) 
        RETURNING id
    `;
    const queryValues = [satisfaction, response_speed, comments];

    try {
        // 4. تنفيذ الاستعلام لحفظ الإجابات
        const result = await pool.query(queryText, queryValues);
        const newResponseId = result.rows[0].id;
        
        console.log(`✅ تم حفظ إجابة استبيان جديدة بنجاح. ID: ${newResponseId}`);

        // 5. إرسال رسالة شكر بسيطة للمستخدم مع رابط العودة
        res.send(`
            <!DOCTYPE html>
            <html lang="ar" dir="rtl">
            <head>
                <meta charset="UTF-8">
                <title>شكرًا</title>
                <style>
                    body { font-family: Arial, sans-serif; text-align: center; margin-top: 50px; direction: rtl; }
                    .back-link { display: block; margin-top: 20px; padding: 10px; background-color: #007bff; color: white; text-decoration: none; border-radius: 4px; width: 200px; margin: 20px auto; }
                    .back-link:hover { background-color: #0056b3; }
                </style>
            </head>
            <body>
                <h1>شكرًا لك!</h1>
                <p>لقد تم استلام إجابتك (رقم ${newResponseId}) بنجاح وحفظها في قاعدة البيانات.</p>
                <a href="/" class="back-link">العودة إلى نموذج الشكاوى</a>
            </body>
            </html>
        `);
        
    } catch (error) {
        console.error('❌ خطأ في حفظ بيانات الاستبيان:', error.stack);
        res.status(500).send('حدث خطأ داخلي أثناء حفظ بيانات الاستبيان.');
    }
});

// تشغيل الخادم
app.listen(port, () => {
    console.log(`تم تشغيل الخادم بنجاح على المنفذ ${port}`);
    console.log(`يمكنك زيارة الصفحة الآن عبر: http://localhost:${port}`);
});