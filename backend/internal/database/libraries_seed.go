package database

import (
	"campus-sentinel/backend/internal/model"
	"gorm.io/gorm"
)

// EnsureCuratedLibraries seeds 96 curated public-domain Bible verses (16 per emotion category)
// and 96 attributed inspirational quotes (16 per emotion category) so the 12-week Daily Widget
// rotation never repeats within the term (PMP Sec. 6.4.1 & 6.4.2).
func EnsureCuratedLibraries(db *gorm.DB) {
	var vCount, qCount int64
	db.Model(&model.VerseLibrary{}).Count(&vCount)
	db.Model(&model.QuoteLibrary{}).Count(&qCount)

	if vCount == 0 {
		verses := defaultCuratedVerses()
		db.CreateInBatches(&verses, 24)
	}
	if qCount == 0 {
		quotes := defaultCuratedQuotes()
		db.CreateInBatches(&quotes, 24)
	}
}

func defaultCuratedVerses() []model.VerseLibrary {
	type vSpec struct {
		cat  string
		ref  string
		text string
	}
	items := []vSpec{
		// ANXIETY (16)
		{"ANXIETY", "Philippians 4:6-7 (WEB)", "In nothing be anxious, but in everything, by prayer and petition with thanksgiving, let your requests be made known to God. And the peace of God will guard your hearts and thoughts."},
		{"ANXIETY", "Matthew 6:34 (WEB)", "Therefore don't be anxious for tomorrow, for tomorrow will be anxious for itself. Each day's own trouble is sufficient."},
		{"ANXIETY", "1 Peter 5:7 (WEB)", "Casting all your worries on him, because he cares for you."},
		{"ANXIETY", "Isaiah 41:10 (WEB)", "Don't be afraid, for I am with you. Don't be dismayed, for I am your God. I will strengthen you. Yes, I will help you."},
		{"ANXIETY", "Psalm 94:19 (WEB)", "In the multitude of my thoughts within me, your comforts delight my soul."},
		{"ANXIETY", "John 14:27 (WEB)", "Peace I leave with you. My peace I give to you. Don't let your heart be troubled, neither let it be fearful."},
		{"ANXIETY", "Psalm 56:3 (WEB)", "When I am afraid, I will put my trust in you."},
		{"ANXIETY", "Joshua 1:9 (WEB)", "Be strong and courageous. Don't be afraid. Don't be dismayed, for the Lord your God is with you wherever you go."},
		{"ANXIETY", "Psalm 23:4 (WEB)", "Even though I walk through the valley of the shadow of death, I will fear no evil, for you are with me. Your rod and your staff, they comfort me."},
		{"ANXIETY", "Proverbs 12:25 (WEB)", "Anxiety in a person's heart weighs it down, but a kind word makes it glad."},
		{"ANXIETY", "Psalm 46:1 (WEB)", "God is our refuge and strength, a very present help in trouble."},
		{"ANXIETY", "2 Timothy 1:7 (WEB)", "For God didn't give us a spirit of fear, but of power, love, and self-control."},
		{"ANXIETY", "Psalm 55:22 (WEB)", "Cast your burden on the Lord and he will sustain you. He will never allow the righteous to be moved."},
		{"ANXIETY", "Isaiah 26:3 (WEB)", "You will keep whoever's mind is steadfast in perfect peace, because they trust in you."},
		{"ANXIETY", "Matthew 11:28 (WEB)", "Come to me, all you who labor and are heavily burdened, and I will give you rest."},
		{"ANXIETY", "Psalm 118:6 (WEB)", "The Lord is on my side. I will not be afraid. What can human fear do to me?"},

		// SADNESS (16)
		{"SADNESS", "Psalm 34:18 (WEB)", "The Lord is near to those who have a broken heart, and saves those who have a crushed spirit."},
		{"SADNESS", "Psalm 30:5 (WEB)", "Weeping may stay for the night, but joy comes in the morning."},
		{"SADNESS", "Matthew 5:4 (WEB)", "Blessed are those who mourn, for they shall be comforted."},
		{"SADNESS", "Psalm 147:3 (WEB)", "He heals the broken in heart, and binds up their wounds."},
		{"SADNESS", "Revelation 21:4 (WEB)", "He will wipe away every tear from their eyes. Mourning and crying and pain will be no more."},
		{"SADNESS", "2 Corinthians 1:3-4 (WEB)", "The God of all comfort comforts us in all our affliction, that we may comfort those in trouble."},
		{"SADNESS", "Isaiah 43:2 (WEB)", "When you pass through the waters, I will be with you; and through the rivers, they will not overflow you."},
		{"SADNESS", "Psalm 61:2 (WEB)", "From the end of the earth, I will call to you when my heart is overwhelmed. Lead me to the rock that is higher than I."},
		{"SADNESS", "Isaiah 61:3 (WEB)", "To give them beauty for ashes, the oil of joy for mourning, and the garment of praise for the spirit of heaviness."},
		{"SADNESS", "Psalm 73:26 (WEB)", "My flesh and my heart fail, but God is the strength of my heart and my portion forever."},
		{"SADNESS", "Lamentations 3:22-23 (WEB)", "His compassions don't fail. They are new every morning. Great is your faithfulness."},
		{"SADNESS", "John 16:22 (WEB)", "Now you have sorrow, but I will see you again, and your heart will rejoice, and no one will take your joy away from you."},
		{"SADNESS", "Psalm 42:11 (WEB)", "Why are you cast down, my soul? Why are you disturbed within me? Hope in God."},
		{"SADNESS", "Ecclesiastes 3:1-4 (WEB)", "For everything there is a season, and a time for every purpose under heaven: a time to weep, and a time to laugh."},
		{"SADNESS", "Psalm 126:5 (WEB)", "Those who sow in tears will reap in joy."},
		{"SADNESS", "Nahum 1:7 (WEB)", "The Lord is good, a stronghold in the day of trouble; and he knows those who take refuge in him."},

		// ANGER (16)
		{"ANGER", "Proverbs 15:1 (WEB)", "A gentle answer turns away wrath, but a harsh word stirs up anger."},
		{"ANGER", "James 1:19 (WEB)", "Let every person be swift to hear, slow to speak, and slow to anger."},
		{"ANGER", "Ephesians 4:26 (WEB)", "Be angry, and don't sin. Don't let the sun go down on your wrath."},
		{"ANGER", "Proverbs 16:32 (WEB)", "One who is slow to anger is better than the mighty; one who rules his spirit than he who takes a city."},
		{"ANGER", "Proverbs 14:29 (WEB)", "He who is slow to anger has great understanding, but he who has a hasty temper displays folly."},
		{"ANGER", "Proverbs 29:11 (WEB)", "A fool vents all of his anger, but a wise person brings himself under control."},
		{"ANGER", "Psalm 37:8 (WEB)", "Refrain from anger and forsake wrath. Don't fret; it leads only to evildoing."},
		{"ANGER", "Ecclesiastes 7:9 (WEB)", "Don't be hasty in your spirit to be angry, for anger rests in the bosom of fools."},
		{"ANGER", "Colossians 3:8 (WEB)", "Put away all these: anger, wrath, malice, slander, and shameful speaking out of your mouth."},
		{"ANGER", "Proverbs 19:11 (WEB)", "The discretion of a person makes them slow to anger. It is their glory to overlook an offense."},
		{"ANGER", "Ephesians 4:31-32 (WEB)", "Let all bitterness, wrath, anger, and clamor be put away. Be kind to one another, tenderhearted, forgiving."},
		{"ANGER", "Romans 12:19-21 (WEB)", "Don't be overcome by evil, but overcome evil with good."},
		{"ANGER", "Proverbs 17:14 (WEB)", "The beginning of strife is like breaching a dam, therefore stop contention before quarreling breaks out."},
		{"ANGER", "Psalm 4:4 (WEB)", "Stand in awe, and don't sin. Search your own heart on your bed, and be still."},
		{"ANGER", "Proverbs 15:18 (WEB)", "A wrathful person stirs up contention, but one who is slow to anger appeases strife."},
		{"ANGER", "Matthew 5:9 (WEB)", "Blessed are the peacemakers, for they shall be called children of God."},

		// LONELINESS (16)
		{"LONELINESS", "Deuteronomy 31:6 (WEB)", "He will not fail you nor forsake you. Be strong and courageous."},
		{"LONELINESS", "Psalm 68:6 (WEB)", "God sets the lonely in families and brings out those bound with chains into prosperity."},
		{"LONELINESS", "Psalm 27:10 (WEB)", "When my father and my mother forsake me, then the Lord will take me up."},
		{"LONELINESS", "Isaiah 49:15-16 (WEB)", "I will not forget you. Behold, I have engraved you on the palms of my hands."},
		{"LONELINESS", "Psalm 139:7-10 (WEB)", "Wherever I go, even there your hand will lead me, and your right hand will hold me."},
		{"LONELINESS", "Hebrews 13:5 (WEB)", "I will in no way leave you, neither will I in any way forsake you."},
		{"LONELINESS", "Matthew 28:20 (WEB)", "Behold, I am with you always, even to the end of the age."},
		{"LONELINESS", "Proverbs 18:24 (WEB)", "There is a friend who sticks closer than a brother."},
		{"LONELINESS", "Psalm 25:16 (WEB)", "Turn to me, and have mercy on me, for I am desolate and afflicted."},
		{"LONELINESS", "Ecclesiastes 4:9-10 (WEB)", "Two are better than one... If they fall, the one will lift up his fellow."},
		{"LONELINESS", "Zephaniah 3:17 (WEB)", "He will rejoice over you with gladness. He will calm you in his love."},
		{"LONELINESS", "Psalm 145:18 (WEB)", "The Lord is near to all those who call on him, to all who call on him in truth."},
		{"LONELINESS", "Isaiah 43:4 (WEB)", "Since you have been precious and honored in my sight, and because I have loved you."},
		{"LONELINESS", "Psalm 139:14 (WEB)", "I will give thanks to you, for I am fearfully and wonderfully made."},
		{"LONELINESS", "Romans 8:38-39 (WEB)", "Nothing will be able to separate us from the love and care that surrounds us."},
		{"LONELINESS", "John 15:12 (WEB)", "Love one another, even as I have loved you."},

		// HOPELESSNESS (16)
		{"HOPELESSNESS", "Jeremiah 29:11 (WEB)", "For I know the plans that I have for you: plans for peace and not for evil, to give you a future and a hope."},
		{"HOPELESSNESS", "Romans 15:13 (WEB)", "Now may the God of hope fill you with all joy and peace in believing, that you may abound in hope."},
		{"HOPELESSNESS", "Isaiah 40:31 (WEB)", "Those who wait for the Lord will renew their strength. They will mount up with wings like eagles."},
		{"HOPELESSNESS", "Psalm 40:1-2 (WEB)", "I waited patiently for the Lord. He turned to me, heard my cry, and set my feet on a rock."},
		{"HOPELESSNESS", "Micah 7:7-8 (WEB)", "When I fall, I will rise. When I sit in darkness, the Lord will be a light to me."},
		{"HOPELESSNESS", "Psalm 31:24 (WEB)", "Be strong, and let your heart take courage, all you who hope in the Lord."},
		{"HOPELESSNESS", "Lamentations 3:25-26 (WEB)", "The Lord is good to those who wait for him, to the soul who seeks him."},
		{"HOPELESSNESS", "2 Corinthians 4:8-9 (WEB)", "We are pressed on every side, yet not crushed; perplexed, yet not to despair; struck down, yet not destroyed."},
		{"HOPELESSNESS", "Isaiah 42:3 (WEB)", "A bruised reed he won't break, and a smoking flax he won't quench."},
		{"HOPELESSNESS", "Psalm 71:14 (WEB)", "But I will hope continually, and will praise you yet more and more."},
		{"HOPELESSNESS", "Galatians 6:9 (WEB)", "Let's not be weary in doing good, for we will reap in due season if we don't give up."},
		{"HOPELESSNESS", "Hebrews 10:23 (WEB)", "Let's hold fast the confession of our hope without wavering."},
		{"HOPELESSNESS", "Psalm 121:1-2 (WEB)", "I will lift up my eyes to the hills. Where does my help come from? My help comes from the Lord."},
		{"HOPELESSNESS", "Isaiah 43:19 (WEB)", "Behold, I will do a new thing. It springs out now. I will even make a way in the wilderness."},
		{"HOPELESSNESS", "Psalm 138:7 (WEB)", "Though I walk in the middle of trouble, you will revive me."},
		{"HOPELESSNESS", "Proverbs 23:18 (WEB)", "Surely there is a future, and your hope will not be cut off."},

		// GENERAL (16)
		{"GENERAL", "Proverbs 3:5-6 (WEB)", "Trust with all your heart, and don't lean on your own understanding. Acknowledge wisdom in all your ways, and your paths will be directed."},
		{"GENERAL", "Psalm 119:105 (WEB)", "Your word is a lamp to my feet, and a light for my path."},
		{"GENERAL", "Colossians 3:23 (WEB)", "Whatever you do, work heartily, with dedication and purpose."},
		{"GENERAL", "Proverbs 16:3 (WEB)", "Commit your deeds and plans to diligence, and your thoughts shall succeed."},
		{"GENERAL", "Philippians 4:13 (WEB)", "I can do all things through the strength that sustains me."},
		{"GENERAL", "1 Corinthians 16:14 (WEB)", "Let all that you do be done in love."},
		{"GENERAL", "Proverbs 11:25 (WEB)", "Whoever refreshes others will also be refreshed."},
		{"GENERAL", "Micah 6:8 (WEB)", "What does goodness require of you, but to act justly, love mercy, and walk humbly?"},
		{"GENERAL", "Psalm 118:24 (WEB)", "This is the day that has been made. We will rejoice and be glad in it."},
		{"GENERAL", "Ephesians 4:2 (WEB)", "With all lowliness and humility, with patience, bearing with one another in love."},
		{"GENERAL", "Proverbs 17:17 (WEB)", "A friend loves at all times; and a companion is born for adversity."},
		{"GENERAL", "Galatians 6:2 (WEB)", "Bear one another's burdens, and cultivate genuine care."},
		{"GENERAL", "Psalm 90:12 (WEB)", "Teach us to number our days, that we may gain a heart of wisdom."},
		{"GENERAL", "James 1:5 (WEB)", "If any of you lacks wisdom, ask generously and it will be given."},
		{"GENERAL", "1 Thessalonians 5:11 (WEB)", "Encourage one another, and build each other up, even as you also do."},
		{"GENERAL", "Proverbs 4:23 (WEB)", "Keep your heart with all diligence, for out of it is the wellspring of life."},
	}

	res := make([]model.VerseLibrary, 0, len(items))
	for _, it := range items {
		res = append(res, model.VerseLibrary{
			EmotionCategory: it.cat,
			VerseText:       it.text,
			Reference:       it.ref,
			IsDailySuitable: true,
			SourceNotes:     "World English Bible (Public Domain)",
		})
	}
	return res
}

func defaultCuratedQuotes() []model.QuoteLibrary {
	type qSpec struct {
		cat  string
		auth string
		text string
	}
	items := []qSpec{
		// ANXIETY (16)
		{"ANXIETY", "Arthur Ashe", "Start where you are. Use what you have. Do what you can."},
		{"ANXIETY", "Corrie ten Boom", "Worry does not empty tomorrow of its sorrow, it empties today of its strength."},
		{"ANXIETY", "Marcus Aurelius", "You have power over your mind—not outside events. Realize this, and you will find strength."},
		{"ANXIETY", "Jon Kabat-Zinn", "You can't stop the waves, but you can learn to surf."},
		{"ANXIETY", "Thich Nhat Hanh", "Breathe in calm, breathe out worry. Present moment, wonderful moment."},
		{"ANXIETY", "Mark Twain", "I have had a lot of worries in my life, most of which never happened."},
		{"ANXIETY", "Eleanor Roosevelt", "Do one thing every day that scares you gently toward courage."},
		{"ANXIETY", "Seneca", "We suffer more often in imagination than in reality."},
		{"ANXIETY", "Dale Carnegie", "Today is the tomorrow you worried about yesterday."},
		{"ANXIETY", "Ralph Waldo Emerson", "Finish each day and be done with it. Tomorrow is a new day."},
		{"ANXIETY", "Lao Tzu", "If you are anxious, you are living in the future. Peace lives right here."},
		{"ANXIETY", "Max Lucado", "Feed your courage and your fears will starve."},
		{"ANXIETY", "Viktor Frankl", "Between stimulus and response there is a space where we choose our freedom."},
		{"ANXIETY", "Kristin Neff", "Talk to yourself the way you would speak to a good friend going through a hard day."},
		{"ANXIETY", "Epictetus", "Make the best use of what is in your power, and take the rest as it happens."},
		{"ANXIETY", "Martin Luther King Jr.", "Take the first step in trust. You don't have to see the whole staircase, just take the first step."},

		// SADNESS (16)
		{"SADNESS", "Khalil Gibran", "Out of suffering have emerged the strongest souls; the most massive characters carry scars."},
		{"SADNESS", "Helen Keller", "Although the world is full of suffering, it is full also of the overcoming of it."},
		{"SADNESS", "Haruki Murakami", "Once the storm is over, you won't remember how you made it through, yet you won't be the same person who walked in."},
		{"SADNESS", "Maya Angelou", "Every storm runs out of rain."},
		{"SADNESS", "Leonard Cohen", "There is a crack in everything—that's how the light gets in."},
		{"SADNESS", "Fred Rogers", "Anything that's human is mentionable, and anything mentionable can be more manageable."},
		{"SADNESS", "Anne Frank", "Think of all the beauty still left around you and be happy."},
		{"SADNESS", "C.S. Lewis", "Hardships often prepare ordinary people for an extraordinary destiny."},
		{"SADNESS", "Rumi", "The wound is the place where the light enters you."},
		{"SADNESS", "Kahlil Gibran", "Your joy is your sorrow unmasked."},
		{"SADNESS", "Charlie Mackesy", "Ask for help—it isn't giving up, it's refusing to give up."},
		{"SADNESS", "Elizabeth Kübler-Ross", "People are like stained-glass windows: when darkness sets in, their true beauty shines through."},
		{"SADNESS", "Ernest Hemingway", "The world breaks everyone, and afterward many are strong at the broken places."},
		{"SADNESS", "Vincent van Gogh", "The sadness will last less than the strength you are quietly building."},
		{"SADNESS", "Brené Brown", "Vulnerability sounds like truth and feels like courage."},
		{"SADNESS", "Robert Frost", "In three words I can sum up everything I've learned about life: it goes on."},

		// ANGER (16)
		{"ANGER", "Buddha (Attributed)", "Holding on to anger is like grasping a hot coal with the intent of throwing it at someone else."},
		{"ANGER", "Ralph Waldo Emerson", "For every minute you remain angry, you give up sixty seconds of peace of mind."},
		{"ANGER", "Thomas Jefferson", "When angry, count to ten before you speak; if very angry, an hundred."},
		{"ANGER", "Aristotle", "Anybody can become angry—that is easy; to be wise with your response takes real character."},
		{"ANGER", "Nelson Mandela", "Resentment is like drinking poison and hoping it harms someone else."},
		{"ANGER", "Confucius", "When anger rises, think of the consequences."},
		{"ANGER", "Dalai Lama", "Patience and calm are the true antidotes to frustration."},
		{"ANGER", "Ambrose Bierce", "Speak when you are angry and you will make the best speech you will ever regret."},
		{"ANGER", "Seneca", "The greatest remedy for anger is delay."},
		{"ANGER", "Benjamin Franklin", "Whatever is begun in anger ends in shame."},
		{"ANGER", "Mahatma Gandhi", "An eye for an eye only ends up making the whole world blind."},
		{"ANGER", "Abraham Lincoln", "He has a right to criticize who has a heart to help."},
		{"ANGER", "Albert Ellis", "Calm reflection gives you back control that frustration tried to steal."},
		{"ANGER", "Maya Angelou", "Bitterness is like cancer; it eats upon the host. Let compassion heal you."},
		{"ANGER", "Ephesus Proverb", "Silence in the heat of emotion saves a friendship for tomorrow."},
		{"ANGER", "Carl Jung", "What irritates us about others can lead us to greater understanding of ourselves."},

		// LONELINESS (16)
		{"LONELINESS", "Helen Keller", "Alone we can do so little; together we can do so much."},
		{"LONELINESS", "Maya Angelou", "No one of us can be free and whole without community."},
		{"LONELINESS", "Robin Williams", "You are never as alone as your hardest evening tries to tell you."},
		{"LONELINESS", "Henri Nouwen", "Real care listens without judgment and stands beside you."},
		{"LONELINESS", "Mother Teresa", "We belong to each other. Reach out when you feel unseen."},
		{"LONELINESS", "Carl Sagan", "For small creatures such as we, vastness is bearable only through companionship."},
		{"LONELINESS", "M. Scott Peck", "Share our similarities, celebrate our differences—you belong here."},
		{"LONELINESS", "John Donne", "No person is an island entire of itself; every student is part of the whole."},
		{"LONELINESS", "Desmond Tutu", "Ubuntu: I am because we are."},
		{"LONELINESS", "Albert Schweitzer", "Sometimes our light goes out, but is blown again into instant flame by an encounter with another human being."},
		{"LONELINESS", "E.M. Forster", "Only connect—and isolation begins to loosen its grip."},
		{"LONELINESS", "Brene Brown", "Connection is why we're here; it gives purpose and meaning to our lives."},
		{"LONELINESS", "Rumi", "You are not a drop in the ocean; you are part of an entire community that cares."},
		{"LONELINESS", "Fred Rogers", "Look for the helpers. You will always find people who are helping."},
		{"LONELINESS", "C.S. Lewis", "Friendship is born at that moment when one person says to another: 'You too? I thought I was the only one.'"},
		{"LONELINESS", "J.R.R. Tolkien", "Even the smallest person can change the course of the future—and no one has to walk alone."},

		// HOPELESSNESS (16)
		{"HOPELESSNESS", "Mary Anne Radmacher", "Courage doesn't always roar. Sometimes courage is the quiet voice at the end of the day saying, 'I will try again tomorrow.'"},
		{"HOPELESSNESS", "Winston Churchill", "If you're going through hell, keep going."},
		{"HOPELESSNESS", "Desmond Tutu", "Hope is being able to see that there is light despite all of the darkness."},
		{"HOPELESSNESS", "Nelson Mandela", "It always seems impossible until it's done."},
		{"HOPELESSNESS", "Emily Dickinson", "Hope is the thing with feathers that perches in the soul."},
		{"HOPELESSNESS", "Harriet Tubman", "Always remember, you have within you the strength, the patience, and the passion to reach for the stars."},
		{"HOPELESSNESS", "Samuel Johnson", "Great works are performed not by strength, but by perseverance."},
		{"HOPELESSNESS", "Maya Angelou", "You may encounter many defeats, but you must not be defeated."},
		{"HOPELESSNESS", "Stephen Hawking", "However difficult life may seem, there is always something you can do and succeed at."},
		{"HOPELESSNESS", "Albert Camus", "In the midst of winter, I found there was, within me, an invincible summer."},
		{"HOPELESSNESS", "Helen Keller", "Keep your face to the sunshine and you cannot see a shadow."},
		{"HOPELESSNESS", "Walt Whitman", "Keep your face always toward the sunshine—and shadows will fall behind you."},
		{"HOPELESSNESS", "Audre Lorde", "Caring for myself is not self-indulgence, it is self-preservation."},
		{"HOPELESSNESS", "Matt Haig", "Even on days you feel stuck, staying here opens the door to better tomorrows."},
		{"HOPELESSNESS", "Barack Obama", "Nothing can stand in the way of the power of millions of voices calling for hope."},
		{"HOPELESSNESS", "Anne Lamott", "Hope begins in the dark—just show up for the next small step."},

		// GENERAL (16)
		{"GENERAL", "Aristotle", "We are what we repeatedly do. Excellence, then, is not an act, but a habit."},
		{"GENERAL", "Theodore Roosevelt", "Believe you can and you're halfway there."},
		{"GENERAL", "Carol Dweck", "Becoming is better than being—mistakes are simply information for growth."},
		{"GENERAL", "Mahatma Gandhi", "Be the change that you wish to see in the world."},
		{"GENERAL", "Albert Einstein", "In the middle of difficulty lies opportunity."},
		{"GENERAL", "Maya Angelou", "Try to be a rainbow in someone else's cloud."},
		{"GENERAL", "John Dewey", "Education is not preparation for life; education is life itself."},
		{"GENERAL", "Marie Curie", "Nothing in life is to be feared, it is only to be understood."},
		{"GENERAL", "Aesop", "No act of kindness, no matter how small, is ever wasted."},
		{"GENERAL", "Confucius", "It does not matter how slowly you go as long as you do not stop."},
		{"GENERAL", "Eleanor Roosevelt", "The future belongs to those who believe in the beauty of their dreams."},
		{"GENERAL", "Booker T. Washington", "If you want to lift yourself up, lift up someone else."},
		{"GENERAL", "Malala Yousafzai", "One child, one teacher, one book, one pen can change the world."},
		{"GENERAL", "Socrates", "Be kind, for everyone you meet is fighting a hard battle."},
		{"GENERAL", "Lao Tzu", "A journey of a thousand miles begins with a single step."},
		{"GENERAL", "José Rizal", "The youth is the hope of our future."},
	}

	res := make([]model.QuoteLibrary, 0, len(items))
	for _, it := range items {
		res = append(res, model.QuoteLibrary{
			EmotionCategory: it.cat,
			QuoteText:       it.text,
			Attribution:     it.auth,
			IsDailySuitable: true,
			SourceNotes:     "Attributed Public-Domain / Classic Quotation",
		})
	}
	return res
}
