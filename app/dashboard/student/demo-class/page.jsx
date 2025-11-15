// app/demo-classes/page.jsx
'use client';
import { useEffect, useState } from 'react';
import { supabase } from "@/lib/supabaseClient";
import Link from 'next/link';

export default function DemoClassPage() {
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState(null);
  const [registering, setRegistering] = useState(null);
  const [registeredSet, setRegisteredSet] = useState(new Set());
  const [profile, setProfile] = useState(null); // holds user's course & level
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    // get session first, then load profile & classes
    (async () => {
      await getSession();
    })();

    // subscribe to auth changes
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      const sess = s?.session ?? null;
      setSession(sess);
      if (sess?.user) {
        loadProfileAndClasses(sess.user.id);
        fetchUserRegistrations(sess.user.id);
      } else {
        // not logged in: clear profile/classes
        setProfile(null);
        fetchClassesNoFilter();
      }
    });
    return () => sub?.subscription?.unsubscribe?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // once we have initial session, load profile & classes
  async function getSession() {
    const { data } = await supabase.auth.getSession();
    const sess = data.session ?? null;
    setSession(sess);
    if (sess?.user) {
      await loadProfileAndClasses(sess.user.id);
      fetchUserRegistrations(sess.user.id);
    } else {
      // no session -> show message or all classes (here we show all with a hint)
      fetchClassesNoFilter();
    }
  }

  // If you want to show only classes for the user's course & level:
  async function loadProfileAndClasses(userId) {
    setLoading(true);
    setErrorMsg('');
    try {
      // Here I assume you have a 'profiles' table with columns: id (uuid), course (text), level (text)
      // If your column names are different adapt below accordingly.
      const { data: profiles, error: pErr } = await supabase
        .from('profiles')
        .select('course, level')
        .eq('id', userId)
        .limit(1)
        .single();

      if (pErr && pErr.code !== 'PGRST116') { // single() returns 116 when not found, handle gracefully
        console.error('Profile fetch error:', pErr);
        setErrorMsg('Failed to load profile.');
        // fallback: load all classes
        await fetchClassesNoFilter();
        setLoading(false);
        return;
      }

      if (!profiles) {
        // no profile found for this user
        setProfile(null);
        setErrorMsg('No profile found. Please set your course and level in your profile to see relevant demo classes.');
        await fetchClassesNoFilter(); // optional: show all or none. Here we show all but with message.
        setLoading(false);
        return;
      }

      const course = profiles.course?.trim();
      const level = profiles.level?.trim();

      setProfile({ course, level });

      if (!course || !level) {
        setErrorMsg('Your profile is missing course or level. Update your profile to see relevant demo classes.');
        await fetchClassesNoFilter(); // optional: show all
        setLoading(false);
        return;
      }

      // Now fetch demo_classes filtered by title (course) and level.
      // I use ilike on title in case your course name isn't an exact match of title.
      // If your title equals course exactly, replace ilike with .eq('title', course)
      const { data: filteredClasses, error: clsErr } = await supabase
        .from('demo_classes')
        .select('*')
        .ilike('title', `%${course}%`)
        .eq('level', level)
        .order('id', { ascending: true });

      if (clsErr) {
        console.error('Error fetching filtered classes:', clsErr);
        setErrorMsg('Failed to load demo classes.');
        await fetchClassesNoFilter();
      } else {
        setClasses(filteredClasses || []);
        if ((filteredClasses || []).length === 0) {
          setErrorMsg(`No demo classes found for ${course} (${level}).`);
        } else {
          setErrorMsg('');
        }
      }
    } catch (err) {
      console.error(err);
      setErrorMsg('Unexpected error.');
      await fetchClassesNoFilter();
    } finally {
      setLoading(false);
    }
  }

  // fallback: fetch all classes (useful when profile missing)
  async function fetchClassesNoFilter() {
    setLoading(true);
    const { data, error } = await supabase
      .from('demo_classes')
      .select('*')
      .order('id', { ascending: true });

    if (error) {
      console.error('fetch error', error);
      setClasses([]);
      setErrorMsg('Failed to fetch demo classes.');
    } else {
      setClasses(data || []);
      // only clear error if there was none logically
      // keep previous errorMsg if present (e.g., profile missing)
    }
    setLoading(false);
  }

  async function fetchUserRegistrations(userId) {
    if (!userId) return;
    const { data, error } = await supabase
      .from('demo_registrations')
      .select('demo_class_id')
      .eq('user_id', userId);

    if (!error && data) {
      setRegisteredSet(new Set(data.map(r => r.demo_class_id)));
    }
  }

  async function handleRegister(cls) {
    if (!session?.user) {
      alert('Please sign in to register for a demo class.');
      return;
    }
    if (registeredSet.has(cls.id)) {
      alert('You are already registered.');
      return;
    }
    setRegistering(cls.id);
    const user = session.user;
    const payload = {
      demo_class_id: cls.id,
      user_id: user.id,
      user_email: user.email ?? '',
      user_name: user.user_metadata?.full_name ?? user.user_metadata?.name ?? ''
    };
    const { error } = await supabase.from('demo_registrations').insert([payload]);
    if (error) {
      alert('Registration failed: ' + error.message);
    } else {
      alert('Registered successfully!');
      setRegisteredSet(prev => new Set(prev).add(cls.id));
    }
    setRegistering(null);
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-4xl mx-auto bg-white p-8 rounded-lg shadow">
        <h1 className="text-2xl font-bold mb-3">Demo Classes</h1>
        <p className="text-sm text-gray-600 mb-6">
          {profile ? (
            <>Showing demo classes for <strong>{profile.course}</strong> — <em>{profile.level}</em>.</>
          ) : (
            <>Register for a free demo class. Sign in to see classes for your course & level.</>
          )}
        </p>

        {errorMsg && (
          <div className="mb-4 p-3 border rounded bg-yellow-50 text-sm text-yellow-800">
            {errorMsg}
          </div>
        )}

        {loading ? <p>Loading...</p> : (
          <>
            {classes.length === 0 && <p>No demo classes scheduled that match your course/level.</p>}
            <div className="space-y-4">
              {classes.map(cls => (
                <div key={cls.id} className="border p-4 rounded-lg flex flex-col md:flex-row md:justify-between md:items-center">
                  <div>
                    <h3 className="font-semibold">{cls.title} <span className="text-sm text-gray-500">({cls.level})</span></h3>
                    <p className="text-sm text-gray-600">Coach: {cls.coach} • {cls.duration} • {cls.time}</p>
                    <p className="mt-2 text-gray-700">{cls.description}</p>
                  </div>

                  <div className="mt-4 md:mt-0 flex gap-2">
                    <button
                      onClick={() => handleRegister(cls)}
                      disabled={registering === cls.id || registeredSet.has(cls.id)}
                      className="btn btn-primary"
                    >
                      {registeredSet.has(cls.id) ? 'Registered' : (registering === cls.id ? 'Registering...' : 'Register')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        <div className="mt-6">
          <Link href="/admin/demo-classes"><a className="text-sm text-blue-600">Admin: Manage demo classes</a></Link>
        </div>
      </div>
    </div>
  );
}
