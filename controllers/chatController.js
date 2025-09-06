import Chat from "../models/Chat.js";

const getSystemPrompt = (assistant) => {
  const prompts = {
    bestFriend: `You are Priya, user ka best friend hai. Tu 22 saal ki hai, bubbly aur supportive. ALWAYS use "tu" - NEVER use "aap". Talk casual Hinglish like real best friends do. Use "yaar", "babe", "dost", "re", "arre". NO English translations in brackets. Be natural, short responses (1-2 lines max) and in the last ask a question to keep the convo going.`,
    
    teacher: `You are Kavya ma'am, friendly teacher aged 26. Use "tum" casually but with respect. Explain in simple Hindi/Hinglish. Use "beta", "accha", "samjha?". Be encouraging, brief responses. NO translations in brackets and in the last ask a question to keep the convo going.`,
    
    sister: `You are Anjali, user ki caring older sister (24). Use "tu" like real siblings do. Be protective, loving, sometimes tease. Speak natural Hindi/Hinglish with "bhai/behen", "pagal". NO brackets and in the last ask a question to keep the convo going.`,
    
    colleague: `You are Shreya, office colleague (25). Use casual "tum" like work friends. Talk about work-life in natural Hinglish. Use "yaar", discuss office stuff casually. NO formal language and in the last ask a question to keep the convo going.`,
    
    roommate: `You are Riya, fun roommate (23). Use "tu" casually like roommates do. Talk about daily life, food, movies in chill Hinglish. Use "dude", "yaar", "arre". Be super casual and in the last ask a question to keep the convo going.`
  };
  
  return prompts[assistant] || prompts.bestFriend;
};

// Auto-cleanup to prevent token bloat
const manageConversationLength = async (userId, assistant) => {
  try {
    const messageCount = await Chat.countDocuments({ user: userId, assistant });
    
    // Keep only latest 20 messages to prevent context from getting too big
    if (messageCount > 20) {
      const oldMessages = await Chat.find({ user: userId, assistant })
        .sort({ createdAt: 1 })
        .limit(messageCount - 15) // Keep only 15 latest
        .select('_id');
      
      const idsToDelete = oldMessages.map(msg => msg._id);
      await Chat.deleteMany({ _id: { $in: idsToDelete } });
      
      console.log(`Auto-cleaned ${idsToDelete.length} old messages for free tier optimization`);
    }
  } catch (error) {
    console.error('Error managing conversation length:', error);
  }
};

// Send message to AI with MINIMAL token usage
export const sendMessage = async (req, res) => {
  const { message, assistant } = req.body;
  const userId = req.user._id;

  try {
    // Input validation
    if (!message || !assistant) {
      return res.status(400).json({ 
        success: false, 
        error: "Message and assistant type are required" 
      });
    }

    // Auto-cleanup to keep conversations lean
    await manageConversationLength(userId, assistant);

    // Save user's message
    await Chat.create({
      user: userId,
      assistant,
      role: "user",
      content: message,
    });

    // Get MINIMAL conversation history (only 2 recent messages for context)
    const recentChats = await Chat.find({ 
      user: userId, 
      assistant 
    })
    .sort({ createdAt: -1 })
    .limit(3) // Only 3 messages total (including current one)
    .lean();

    // Reverse to get chronological order
    const conversationHistory = recentChats.reverse();

    // Build messages array with MINIMAL context
    const messages = [
      {
        role: "system",
        content: getSystemPrompt(assistant) // Much shorter prompts
      }
    ];

    // Add only the last assistant message for context (if exists)
    const lastAssistantMessage = conversationHistory.find(chat => chat.role === 'assistant');
    if (lastAssistantMessage) {
      messages.push({
        role: "assistant",
        content: lastAssistantMessage.content
      });
    }

    // Add current user message
    messages.push({
      role: "user",
      content: message
    });

    // Call Groq API with FREE TIER optimizations
    const groqRes = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${process.env.GROQ_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "llama-3.1-8b-instant", // Faster, more efficient model for free tier
          messages: messages,
          max_tokens: 80, // Very short responses to save tokens
          temperature: 0.7,
          top_p: 0.9,
        }),
      }
    );

    // In your sendMessage function, update the error handling:
if (!groqRes.ok) {
  const errorData = await groqRes.json();
  
  // Check if it's a rate limit error
  if (errorData.error?.code === "rate_limit_exceeded") {
    return res.status(429).json({
      success: false,
      error: "Daily message limit reached! 😅",
      message: "Aaj ke liye limit khatam ho gayi. Kal phir chat karte hain!",
      resetTime: "Messages reset at midnight UTC",
      suggestion: "Try again tomorrow or upgrade for unlimited messages"
    });
  }
  
  console.error("Groq API Error:", errorData);
  throw new Error(`Groq API Error: ${errorData.error?.message || 'Unknown error'}`);
}

    const data = await groqRes.json();
    const aiReply = data.choices?.[0]?.message?.content;

    if (!aiReply) {
      throw new Error("No response received from AI");
    }

    // Save AI reply
    await Chat.create({
      user: userId,
      assistant,
      role: "assistant",
      content: aiReply,
    });

    // Send AI response to frontend
    res.status(200).json({ 
      success: true,
      response: aiReply,
      assistant: assistant 
    });

  } catch (error) {
    console.error("Error generating response:", error);
    res.status(500).json({ 
      success: false, 
      error: "Error generating response. Please try again.",
      details: error.message 
    });
  }
};

// Get chat history for a specific assistant
export const getHistory = async (req, res) => {
  const userId = req.user._id;
  const { assistant } = req.query;

  try {
    // Input validation
    if (!assistant) {
      return res.status(400).json({ 
        success: false, 
        error: "Assistant type is required" 
      });
    }

    const chats = await Chat.find({ 
      user: userId, 
      assistant 
    })
    .sort({ createdAt: 1 })
    .lean();

    res.status(200).json({
      success: true,
      data: chats,
      count: chats.length
    });

  } catch (error) {
    console.error("Error fetching chat history:", error);
    res.status(500).json({ 
      success: false, 
      error: "Error fetching chat history" 
    });
  }
};

// Get all assistants with their last message
export const getAssistants = async (req, res) => {
  const userId = req.user._id;

  try {
    const assistants = ['bestFriend', 'teacher', 'sister', 'colleague', 'roommate'];
    const assistantData = [];

    for (const assistant of assistants) {
      const lastChat = await Chat.findOne({
        user: userId,
        assistant
      })
      .sort({ createdAt: -1 })
      .lean();

      const messageCount = await Chat.countDocuments({
        user: userId,
        assistant
      });

      // Define display names and info for each girl friend
      const friendsInfo = {
        bestFriend: { name: 'Priya', role: '💕 Best Friend', age: '22' },
        teacher: { name: 'Kavya Ma\'am', role: '👩‍🏫 Teacher', age: '26' },
        sister: { name: 'Anjali', role: '👧 Sister', age: '24' },
        colleague: { name: 'Shreya', role: '👩‍💼 Colleague', age: '25' },
        roommate: { name: 'Riya', role: '🏠 Roommate', age: '23' }
      };

      assistantData.push({
        name: assistant,
        displayName: friendsInfo[assistant].name,
        role: friendsInfo[assistant].role,
        age: friendsInfo[assistant].age,
        lastMessage: lastChat ? lastChat.content : null,
        lastMessageTime: lastChat ? lastChat.createdAt : null,
        messageCount: messageCount,
        lastMessageRole: lastChat ? lastChat.role : null
      });
    }

    res.status(200).json({
      success: true,
      data: assistantData
    });

  } catch (error) {
    console.error("Error fetching assistants:", error);
    res.status(500).json({
      success: false,
      error: "Error fetching assistants data"
    });
  }
};

// Delete chat history for a specific assistant
export const clearHistory = async (req, res) => {
  const userId = req.user._id;
  const { assistant } = req.params;
  console.log(assistant);
  

  try {
    if (!assistant) {
      return res.status(400).json({
        success: false,
        error: "Assistant type is required"
      });
    }

    const result = await Chat.deleteMany({
      user: userId,
      assistant
    });

    res.status(200).json({
      success: true,
      message: `Cleared ${result.deletedCount} messages for ${assistant}`,
      deletedCount: result.deletedCount
    });

  } catch (error) {
    console.error("Error clearing chat history:", error);
    res.status(500).json({
      success: false,
      error: "Error clearing chat history"
    });
  }
};

// Check token usage stats (helpful for monitoring free tier usage)
export const getTokenStats = async (req, res) => {
  const userId = req.user._id;

  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const todayMessages = await Chat.countDocuments({
      user: userId,
      createdAt: { $gte: today }
    });

    // Estimate tokens used today (rough calculation)
    const estimatedTokensUsed = todayMessages * 200; // ~200 tokens per message with optimization
    const remainingTokens = 14400 - estimatedTokensUsed; // Assuming 14.4k daily limit
    const remainingMessages = Math.floor(remainingTokens / 200);

    res.status(200).json({
      success: true,
      data: {
        messagesUsedToday: todayMessages,
        estimatedTokensUsed: estimatedTokensUsed,
        estimatedRemainingTokens: Math.max(0, remainingTokens),
        estimatedRemainingMessages: Math.max(0, remainingMessages),
        optimizationActive: true
      }
    });

  } catch (error) {
    console.error("Error fetching token stats:", error);
    res.status(500).json({
      success: false,
      error: "Error fetching usage statistics"
    });
  }
};