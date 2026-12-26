import mongoose from 'mongoose'
import { boolean } from 'zod';

const userSchema = new mongoose.Schema({
    username: {
        type: String,
        required: true,
        trim: true
    },
    email: {
        type: String,
        required: true,
        unique: true
    },
    password: {
        type: String,
        required: true,
    },
    isverifed: {
        type: boolean,
        default: false
    },
    role: {
        type: String,
        default: 'user'
    }
}, { timestamps: true })

userSchema.index(
    { createdAt: 1 },
    { expireAfterSeconds: 300, partialFilterExpression: { isverifed: false } }
)
const UserModel = mongoose.model('User', userSchema)
export default UserModel;