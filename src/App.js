import React, { useState, useEffect } from 'react';
import './App.css';

function App() {
  const [status, setStatus] = useState('');
  const [compareStatus, setCompareStatus] = useState('');
  const [tasks, setTasks] = useState([]);
  const [taskCounter, setTaskCounter] = useState(0);
  const [healthData, setHealthData] = useState({});
  const [overallHealth, setOverallHealth] = useState('Loading...');

  useEffect(() => {
    fetch('/api/tasks')
      .then(res => res.json())
      .then(data => {
        setTasks(data.tasks);
        setTaskCounter(data.tasks.length);
        data.tasks.forEach(task => {
          if (!task.finish_time && task.status !== 'done' && task.status !== 'error') {
            pollStatus(task.task_id);
          }
        });
      });

    updateHealthTable();
    const interval = setInterval(updateHealthTable, 15000);
    return () => clearInterval(interval);
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus('Processing...');
    const form = e.target;
    const formData = new FormData(form);

    const filename = form.file.files[0].name;
    const time = new Date().toLocaleString();
    formData.append('analysis_mode', form.analysis_mode.value);

    const response = await fetch('/api/upload', {
      method: 'POST',
      body: formData
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      setStatus('Error: ' + (err.error || 'Upload failed'));
      return;
    }

    const { task_id } = await response.json();
    const newTask = {
      number: taskCounter + 1,
      task_id,
      filename,
      analysis_mode: form.analysis_mode.value,
      start_time: time,
      finish_time: null,
      processing_time: null,
      status: null,
      download_url: null
    };

    setTasks(prev => [...prev, newTask]);
    setTaskCounter(prev => prev + 1);
    setStatus('✅ Uploaded. Processing started…');
    pollStatus(task_id);
  };

  const handleCompare = async (e) => {
  e.preventDefault();
  setCompareStatus('Comparing...');
  const form = e.target;
  const fd = new FormData();

  if (!form.zipA.files[0] || !form.zipB.files[0]) {
    setCompareStatus('Please pick both ZIP files.');
    return;
  }
  fd.append('zipA', form.zipA.files[0]);
  fd.append('zipB', form.zipB.files[0]);

  try {
    const res = await fetch('/api/compare-versions', { method: 'POST', body: fd });
    const ctype = res.headers.get('content-type') || '';

    if (res.ok && ctype.includes('application/zip')) {
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'comparison_texts.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      setCompareStatus('✅ Download started');
    } else if (ctype.includes('application/json')) {
      const err = await res.json();
      setCompareStatus('❌ ' + (err.error || 'Compare failed') + (err.details ? `\nDetails:\n${err.details}` : ''));
    } else {
      const text = await res.text();
      setCompareStatus('❌ Compare failed' + (text ? `\nDetails:\n${text}` : ''));
    }
  } catch (err) {
    console.error(err);
    setCompareStatus('❌ Network error');
  }
};


  const pollStatus = (task_id) => {
    const poll = async () => {
      try {
        const res = await fetch(`/api/status/${task_id}`);
        const data = await res.json();

        setTasks(prev =>
          prev.map(t => t.task_id === task_id ? { ...t, ...data } : t)
        );

        if (!data.finish_time && data.status !== 'error' && data.status !== 'unknown') {
          setTimeout(poll, 5000);
        }
      } catch (err) {
        console.error(`Polling error for ${task_id}`, err);
      }
    };
    poll();
  };

  const clearTask = async (task_id) => {
    if (!window.confirm('Clear the task with related data?')) return;
    const response = await fetch(`/api/clear-task/${task_id}`, { method: 'GET' });
    if (response.ok) {
      setTasks(prev => prev.filter(t => t.task_id !== task_id));
    } else {
      alert('Failed to clear task.');
    }
  };

  const clearAllTasks = async () => {
    if (!window.confirm('Clear ALL tasks and related data?')) return;
    const response = await fetch('/api/clear-all-tasks', { method: 'GET' });
    if (response.ok) {
      setTasks([]);
    } else {
      alert('Failed to clear all tasks.');
    }
  };

  const updateHealthTable = async () => {
    try {
      const res = await fetch('/api/health-summary');
      const data = await res.json();
      setHealthData(data);

      const states = Object.values(data);
      if (states.every(s => s === 'running')) {
        setOverallHealth('✅ All services running');
      } else if (states.some(s => s === 'down')) {
        setOverallHealth('🔴 Some services are down');
      } else {
        setOverallHealth('🟠 Services are still starting up...');
      }
    } catch (err) {
      console.error("Health fetch failed:", err);
      setOverallHealth('❌ Failed to fetch health');
    }
  };

  return (
    <div style={{ padding: '20px' }}>
      <div style={{ position: 'absolute', top: 10, right: 10 }}>
        <div id="overall-status" style={{ marginBottom: 8, fontWeight: 'bold' }}>
          Services load status: <span>{overallHealth}</span>
        </div>
        <table className="health-table">
          <thead>
            <tr><th>Service</th><th>Status</th></tr>
          </thead>
          <tbody>
            {Object.entries(healthData).map(([service, status]) => {
              const color = status === 'healthy' || status === 'running' ? 'green'
                : status === 'starting' || status === 'initializing' ? 'orange'
                : 'red';
              return (
                <tr key={service}>
                  <td>{service}</td>
                  <td style={{ color, fontWeight: 'bold' }}>{status}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h1>Upload PDF ZIP for Analysis</h1>
      <form onSubmit={handleSubmit} encType="multipart/form-data" style={{ display: 'grid', gap: 8, maxWidth: 460 }}>
        <input type="file" name="file" accept=".zip" required />
        <label htmlFor="analysis_mode" style={{ display: 'block', marginTop: '10px' }}>Analysis Mode:</label>
        <select name="analysis_mode" required>
          <option value="full">Full</option>
          <option value="simplified">Simplified (no LLM)</option>
        </select>
        <button type="submit">Upload and Process</button>
        <div style={{ fontStyle: 'italic' }}>{status}</div>
      </form>

      <h1 style={{ marginTop: 24 }}>Compare Two Version ZIPs</h1>
      <form onSubmit={handleCompare} encType="multipart/form-data" style={{ display: 'grid', gap: 8, maxWidth: 460 }}>
        <label>
          Folder A (.zip):
          <input type="file" name="zipA" accept=".zip" required />
        </label>
        <label>
          Folder B (.zip):
          <input type="file" name="zipB" accept=".zip" required />
        </label>
        <button type="submit">Compare &amp; Download</button>
        <div style={{ fontStyle: 'italic' }}>{compareStatus}</div>
      </form>

      <h2 style={{ marginTop: 24 }}>
        Tasks
        <button
          onClick={clearAllTasks}
          style={{ marginLeft: 10, color: 'red', border: '1px solid red', background: 'none', cursor: 'pointer' }}
        >
          Clear All
        </button>
      </h2>

      <table border="1">
        <thead>
          <tr>
            <th>#</th>
            <th>Filename</th>
            <th>Mode</th>
            <th>Task ID</th>
            <th>Start</th>
            <th>Finish</th>
            <th>Time</th>
            <th>Status</th>
            <th>Download</th>
            <th>Clear</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map(task => (
            <tr key={task.task_id}>
              <td>{task.number}</td>
              <td>{task.filename}</td>
              <td>{task.analysis_mode}</td>
              <td>{task.task_id}</td>
              <td>{task.start_time}</td>
              <td>{task.finish_time || '-'}</td>
              <td>
                {task.processing_time != null
                  ? `${Math.floor(task.processing_time / 60)}m ${Math.round(task.processing_time % 60)}s`
                  : '-'}
              </td>
              <td>
                {task.status === 'done'
                  ? '✅ Complete'
                  : task.status === 'error'
                  ? '❌ Error'
                  : task.status || '⏳ Processing'}
              </td>
              <td>
                {task.download_url
                  ? <a href={task.download_url} target="_blank" rel="noopener noreferrer">Download</a>
                  : '-'}
              </td>
              <td>
                <button
                  onClick={() => clearTask(task.task_id)}
                  style={{ color: 'red', border: 'none', background: 'none', cursor: 'pointer' }}
                >
                  X
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default App;
