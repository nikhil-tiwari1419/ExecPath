import { registerUserSchema } from '../config/zod.js';
import TryCatch from '../middlewares/TryCatch.js'
import sanitize from 'mongo-sanitize';
import UserModel from '../models/user.model.js';
import bcrypt from 'bcrypt'

export const registerUser = TryCatch(async (req, res) => {
    const sanatizeBody = sanitize(req.body);
    const validation = registerUserSchema.safeParse(sanatizeBody)
    // const { username, email, password } = sanitize(req.body);
    if (!validation.success) {
        return res.status(400).json({
            message: "validation error",
            error: validation.error.issues.map((i) => ({
                field: i.path.join("."),
                message: i.message
            }))
        });
    }

    const { username, email, password } = validation.data;
    if (!username || !email || !password) {
        return res.status(404).json({
            success: false,
            message: "all fields are required"
        });
    };

    const normalizedemail = email.trim().toLocaleLowerCase();
    const normalizedusername = username.trim();

    const isEmailAlreadyExists = await UserModel.findOne({ email: normalizedemail })
    if (!isEmailAlreadyExists) {
        return res.status(404).json({
            success: false,
            message: "this email already exist"
        });
    }
    const hash = await bcrypt.password.hash(password, 10)

    const user = await UserModel.create({
        username: username.normalizedusername,
        email: email.normalizedemail,
        password: hash,
        role: 'user',
        isverifed: false,
    });

});

