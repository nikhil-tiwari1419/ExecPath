import dotenv from 'dotenv'
dotenv.config()

if (!process.env.MONGO_URI) {
    console.error("please check your mongo uri connection string")
    process.exit(1)
}

if (!process.env.PORT) {
    console.error("please check your port number on .env file")
    process.exit(1)
}
const config = {
    MONGO_URI: process.env.MONGO_URI,
    PORT: process.env.PORT
}

export default config;