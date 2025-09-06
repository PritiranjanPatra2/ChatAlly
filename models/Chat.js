import mongoose from "mongoose";

const chatSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    assistant: {
      type: String,
      enum: ["bestFriend", "teacher", "sister", "colleague", "roommate"], // 5 AI girl friends
      required: true,
    },
    role: {
      type: String,
      enum: ["user", "assistant"],
      required: true,
    },
    content: {
      type: String,
      required: true,
    },
    // Optional: Add metadata for better tracking
    tokens: {
      type: Number,
      default: 0
    },
    model: {
      type: String,
      default: "llama-3.1-8b-instant" // Updated to match your controller
    },
    // Optional: Store conversation session info
    sessionId: {
      type: String,
      default: null
    },
    // Optional: Add reaction/feedback system
    reaction: {
      type: String,
      enum: ["like", "dislike", null],
      default: null
    },
    // Optional: Mark important messages
    isImportant: {
      type: Boolean,
      default: false
    }
  },
  { 
    timestamps: true,
    // Add indexes for better query performance
    indexes: [
      { user: 1, assistant: 1, createdAt: -1 },
      { user: 1, createdAt: -1 }
    ]
  }
);

// Add methods to the schema
chatSchema.methods.getDisplayTime = function() {
  return this.createdAt.toLocaleString();
};

// Static method to get conversation stats
chatSchema.statics.getConversationStats = async function(userId, assistant) {
  const stats = await this.aggregate([
    { $match: { user: new mongoose.Types.ObjectId(userId), assistant } },
    {
      $group: {
        _id: null,
        totalMessages: { $sum: 1 },
        userMessages: { $sum: { $cond: [{ $eq: ["$role", "user"] }, 1, 0] } },
        assistantMessages: { $sum: { $cond: [{ $eq: ["$role", "assistant"] }, 1, 0] } },
        firstMessage: { $min: "$createdAt" },
        lastMessage: { $max: "$createdAt" }
      }
    }
  ]);
  
  return stats[0] || {
    totalMessages: 0,
    userMessages: 0,
    assistantMessages: 0,
    firstMessage: null,
    lastMessage: null
  };
};

const Chat = mongoose.model("Chat", chatSchema);
export default Chat;